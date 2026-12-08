"""Sesión del usuario y rol efectivo (paso B-07; sin base de datos ni Supabase real).

Contrato:
* Un ``VerificadorToken`` convierte un token en ``Sesion`` o falla con ``TokenInvalido``. La implementación real
  (verificar la firma con las claves públicas del proyecto, decisión P-01 / B-23) es ``core/supabase_auth.py`` y solo
  se enciende con ``CE_AUTH_MODO``; por defecto el verificador de la aplicación RECHAZA todo, y las pruebas firman
  tokens ficticios con una clave generada en la propia prueba (``tests/ayudas.py``).
* Del token solo se toman ``sub`` (usuario), ``aal`` y el vencimiento ``exp``. El rol y la dependencia NUNCA se
  aceptan del cliente: salen del perfil (DISENO_BACKEND §3.2, punto 2).
* ``rol_efectivo`` repite la regla de ``public.current_rol()`` de ``supabase/27_admin_exige_codigo.sql:30-39``.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any, Literal, Protocol
from uuid import UUID

Aal = Literal["aal1", "aal2"]


class Rol(StrEnum):
    """Los cinco roles (``check`` de ``supabase/01_schema.sql:49-50``)."""

    ADMIN = "admin"
    ALCALDE = "alcalde"
    SECRETARIO = "secretario"
    ENLACE = "enlace"
    CONTROL_INTERNO = "control_interno"


@dataclass(frozen=True, slots=True)
class Perfil:
    """Lo que el backend lee de ``profiles`` (y de ``auth.mfa_factors``) para decidir el rol efectivo."""

    rol: Rol
    activo: bool
    tiene_factor_verificado: bool = False


@dataclass(frozen=True, slots=True)
class Sesion:
    """Sesión ya validada. ``claims`` guarda la carga completa (V-05) y no se imprime."""

    sub: str
    aal: Aal
    vence: datetime
    claims: Mapping[str, Any] = field(default_factory=dict, repr=False, compare=False)


class TokenInvalido(Exception):
    """Token ausente, mal formado, con firma inválida o sin los datos mínimos."""


class TokenVencido(TokenInvalido):
    """Token válido pero vencido."""


class AutenticacionNoDisponible(Exception):
    """No se pudo comprobar el token por una falla ajena al usuario (claves de firma o Auth sin respuesta): 503, no 401.

    El mensaje es para el registro técnico; ``core/permisos.py`` responde un texto fijo.
    """


class VerificadorToken(Protocol):
    """Valida un token de acceso y devuelve la sesión (o falla con ``TokenInvalido``)."""

    async def verificar(self, token: str) -> Sesion: ...


class ProveedorPerfiles(Protocol):
    """Busca el perfil de quien tiene la sesión (B-24: ``core/perfiles_bd.py`` lo lee de ``profiles`` DENTRO de la
    transacción del propio usuario, por eso recibe la ``Sesion`` completa y no solo el ``sub``)."""

    async def obtener(self, sesion: Sesion) -> Perfil | None: ...


class VerificadorRechazaTodo:
    """Verificador por defecto del bloque A: no hay forma real de validar tokens todavía, así que niega."""

    async def verificar(self, token: str) -> Sesion:
        raise TokenInvalido("La validación de tokens no está configurada.")


class PerfilesVacios:
    """Proveedor por defecto del bloque A: no conoce a nadie."""

    async def obtener(self, sesion: Sesion) -> Perfil | None:
        return None


def sesion_desde_claims(claims: Mapping[str, Any], ahora: datetime | None = None) -> Sesion:
    """Convierte claims YA verificados (firma incluida) en ``Sesion``; exige ``sub`` UUID y ``exp`` vigente.

    ``aal`` falta o es desconocido -> ``aal1`` (igual que ``coalesce(auth.jwt() ->> 'aal', 'aal1')``). Cualquier
    claim de rol o dependencia que traiga el token se ignora.

    Sesiones ANÓNIMAS (observación O1 del validador de B-23, 5-dic-2026): Supabase da el rol ``authenticated`` también
    a los usuarios anónimos y los distingue con el claim ``is_anonymous`` (``true`` para anónimos, ``false`` para
    cuentas permanentes; https://supabase.com/docs/guides/auth/auth-anonymous, leída el 5-dic-2026). Esta aplicación
    no tiene usuarios anónimos: se rechaza todo token cuyo ``is_anonymous`` exista y no sea exactamente ``false``
    (también ``"true"``, ``1`` o ``null``: ante la duda, se niega). Un token sin ese claim se acepta como hasta hoy.
    """
    if claims.get("is_anonymous", False) is not False:
        raise TokenInvalido("Las sesiones anónimas no se aceptan.")
    sub = claims.get("sub")
    if not isinstance(sub, str):
        raise TokenInvalido("El token no trae usuario (sub).")
    try:
        sub_normalizado = str(UUID(sub))
    except ValueError as exc:
        raise TokenInvalido("El usuario del token (sub) no es un UUID válido.") from exc

    exp = claims.get("exp")
    if isinstance(exp, bool) or not isinstance(exp, int | float):
        raise TokenInvalido("El token no trae vencimiento (exp).")
    try:
        vence = datetime.fromtimestamp(exp, UTC)
    except (OverflowError, OSError, ValueError) as exc:  # fuera de rango o NaN: no es un vencimiento válido (no 500)
        raise TokenInvalido("El vencimiento del token (exp) no es válido.") from exc
    if vence <= (ahora or datetime.now(UTC)):
        raise TokenVencido("El token venció.")

    aal: Aal = "aal2" if claims.get("aal") == "aal2" else "aal1"
    return Sesion(sub=sub_normalizado, aal=aal, vence=vence, claims=dict(claims))


def rol_efectivo(perfil: Perfil, aal: Aal) -> Rol | None:
    """Rol con el que puede actuar la sesión, o ``None``: misma regla que ``current_rol()`` (script 27).

    * perfil inactivo -> sin rol (``where p.id = auth.uid() and p.activo``, 27:41);
    * admin sin ``aal2`` -> sin rol (27:32-34);
    * alcalde o control interno sin ``aal2`` y con factor verificado -> sin rol (27:35-38);
    * en los demás casos, su rol.
    """
    if not perfil.activo:
        return None
    if perfil.rol is Rol.ADMIN and aal != "aal2":
        return None
    if perfil.rol in (Rol.ALCALDE, Rol.CONTROL_INTERNO) and aal != "aal2" and perfil.tiene_factor_verificado:
        return None
    return perfil.rol
