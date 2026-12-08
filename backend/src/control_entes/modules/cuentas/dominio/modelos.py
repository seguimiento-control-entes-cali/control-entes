"""Tipos y reglas del módulo ``cuentas`` (B-37; sin web ni base).

* ``Cuenta``: ``frontend/src/dominio/cuentas.ts:13-20`` (lo que arma ``lista()``, ``frontend/src/datos/supabase/
  index.ts:953-964``: correo y nombre vacíos si faltan).
* ``AccionCuenta``: ``cuentas.ts:24-31``. ``clave_temporal`` NO es una acción de ``gestionar``: tiene su propia ruta.
* ``mensaje_de_gestion`` y ``clave_de``: lo que la 3.0 toma de la respuesta de ``gestion-cuentas``
  (``index.ts:983-984`` y ``:1004-1007``).
* ``revisar_cambio``: dos barreras del servidor que la 3.0 cumple por su cuenta y que aquí se exigen:
  1. una cuenta INACTIVA no se activa con un cambio directo en ``profiles``: pasa por la acción ``activar`` de
     ``gestion-cuentas``, que la asegura si no nació por invitación (contraseña aleatoria, quita los factores de dos
     pasos y envía el enlace; hallazgo L-53, ``gestion-cuentas/index.ts:96-122``). Es lo que hace ``guardarOtraCuenta``
     de la 3.0 (``cuentas.ts:100-123``): guarda con ``activo: false`` y luego llama a ``activar``;
  2. el Super administrador no se quita a sí mismo el rol ni se desactiva (quedaría sin acceso a la administración;
     la función ya lo impide para «desactivar», ``index.ts:301``).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Final, Literal, Protocol

AccionCuenta = Literal[
    "preparar", "activar_invitar", "invitar", "cambiar_correo", "enlace_clave", "activar", "desactivar"
]
ACCIONES: Final[tuple[AccionCuenta, ...]] = (
    "preparar",
    "activar_invitar",
    "invitar",
    "cambiar_correo",
    "enlace_clave",
    "activar",
    "desactivar",
)
# Check de profiles.rol (01_schema.sql:49-50).
RolCuenta = Literal["admin", "alcalde", "secretario", "enlace", "control_interno"]

FUNCION_CUENTAS: Final = "gestion-cuentas"
ACCION_CLAVE_TEMPORAL: Final = "clave_temporal"  # gestion-cuentas/index.ts:265

# Textos de la 3.0 (index.ts:985 y :1006).
MENSAJE_LISTO: Final = "Listo"
MENSAJE_SIN_CLAVE: Final = "No se pudo generar la clave temporal."
# Texto de la 3.0 cuando la función no conoce la acción clave_temporal (index.ts:998-1000).
MENSAJE_FUNCION_VIEJA: Final = (
    "Falta actualizar la función gestion-cuentas en Supabase (ver docs/DESPLIEGUE.md, sección Cuentas)."
)
MENSAJE_NO_EXISTE: Final = "La cuenta no existe."
MENSAJE_ACTIVAR: Final = (
    "Para activar una cuenta inactiva use la acción «activar»: la función gestion-cuentas la asegura antes."
)
MENSAJE_PROPIA: Final = "No puede quitarse el rol de Super administrador ni desactivar su propia cuenta."
MENSAJE_SIN_PERMISO: Final = "Tu rol no tiene permiso para esta operación"  # errorRequerimiento (index.ts:102-103)
MENSAJE_DEPENDENCIA: Final = "La dependencia indicada no existe."
LARGO_MENSAJE: Final = 500


@dataclass(frozen=True, slots=True)
class Cuenta:
    id: str
    email: str
    nombre: str
    rol: str
    dependencia_id: int | None
    activo: bool


@dataclass(frozen=True, slots=True)
class CambioCuenta:
    """``guardar(c: Pick<Cuenta, 'id' | 'rol' | 'dependencia_id' | 'activo'>)`` (contratos :276)."""

    id: str
    rol: RolCuenta
    dependencia_id: int | None
    activo: bool


def revisar_cambio(cambio: CambioCuenta, activo_antes: bool, quien: str) -> str | None:
    """El error del cambio (ver el docstring del módulo) o ``None`` si se puede guardar."""
    if cambio.id == quien and (cambio.rol != "admin" or not cambio.activo):
        return MENSAJE_PROPIA
    if cambio.activo and not activo_antes:
        return MENSAJE_ACTIVAR
    return None


def mensaje_de_gestion(datos: dict[str, Any]) -> str:
    """``{ mensaje: r.mensaje ?? 'Listo' }`` (index.ts:983-985)."""
    mensaje = datos.get("mensaje")
    return mensaje[:LARGO_MENSAJE] if isinstance(mensaje, str) else MENSAJE_LISTO


def clave_de(datos: dict[str, Any]) -> tuple[str, str] | None:
    """``{ clave, mensaje }`` o ``None`` si no vino la clave (index.ts:1004-1007: «No se pudo generar…»)."""
    clave = datos.get("clave")
    if not isinstance(clave, str) or not clave:
        return None
    mensaje = datos.get("mensaje")
    return clave, (mensaje[:LARGO_MENSAJE] if isinstance(mensaje, str) else "")


# --- Puertos ------------------------------------------------------------------------------------------------------


class RepositorioCuentas(Protocol):
    async def lista(self) -> list[Cuenta]: ...

    async def guardar(self, cambio: CambioCuenta, quien: str) -> None:
        """Lee el estado actual, aplica ``revisar_cambio`` y guarda, TODO en una transacción (``quien`` = el ``sub`` de
        la sesión). La cuenta que no existe (o no se deja ver) → ``NoEncontrado``."""
        ...


class GestionCuentas(Protocol):
    """La función ``gestion-cuentas``, ya traducida (la infraestructura reenvía con el token del usuario)."""

    async def gestionar(self, accion: AccionCuenta, datos: dict[str, Any]) -> str: ...

    async def clave_temporal(self, cuenta_id: str) -> tuple[str, str]: ...
