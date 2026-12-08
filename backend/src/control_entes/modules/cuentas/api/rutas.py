"""Rutas de ``cuentas`` (B-37; DISENO_BACKEND §11, «identidad / auth / cuentas», y §19).

Ruta → contrato de la 3.0 (``frontend/src/datos/contratos/index.ts:264-277``) → acceso (fuente). Las cuatro son solo
del Super administrador (el contrato lo dice en :266; la función exige admin activo con ``aal2``,
``gestion-cuentas/index.ts:61-69``; ``profiles_upd`` solo deja escribir al admin, ``01_schema.sql:350-351``):

* ``GET`` → ``lista`` (:267);
* ``POST /acciones`` → ``gestionar(accion, datos)`` (:269), reenviado a ``gestion-cuentas``;
* ``POST /{id}/clave-temporal`` → ``claveTemporal(id)`` (:274), reenviado a ``gestion-cuentas``; responde la clave
  con ``Cache-Control: no-store``;
* ``PATCH /{id}`` → ``guardar`` (:276) por la base.
"""

from __future__ import annotations

from typing import Annotated, Final
from uuid import UUID

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from control_entes.core.funciones import funciones_de_la_app, usuario_funciones
from control_entes.core.permisos import ContextoAcceso, acceso_roles, sesion_de
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.cuentas.aplicacion import casos
from control_entes.modules.cuentas.dominio.modelos import AccionCuenta, CambioCuenta, RolCuenta
from control_entes.modules.cuentas.infraestructura.gestion_cuentas import GestionCuentasServidor
from control_entes.modules.cuentas.infraestructura.repositorio_bd import RepositorioCuentasBd

router = APIRouter(prefix="/api/v1/cuentas", tags=["cuentas"])

LARGO_CORREO: Final = 254
LARGO_NOMBRE: Final = 200
LARGO_DEPENDENCIA: Final = 300
SIN_CACHE: Final = {"Cache-Control": "no-store"}


class CuentaRespuesta(BaseModel):
    """``Cuenta`` (``frontend/src/dominio/cuentas.ts:13-20``)."""

    id: str
    email: str
    nombre: str
    rol: str
    dependencia_id: int | None
    activo: bool


class AccionEntrada(BaseModel):
    """``{ accion, ...datos }`` de ``gestionar`` (``index.ts:967``) con los campos que manda la 3.0
    (``PantallaCuentas.tsx:81-87``, ``:179-184``, ``:431``, ``:455-460``; ``cuentas.ts:122``). Campos desconocidos →
    422: a la función solo llega lo que este modelo admite. Qué campo pide cada acción lo revisa la función (400 con su
    texto → 422)."""

    model_config = ConfigDict(extra="forbid")

    accion: AccionCuenta
    id: UUID | None = None
    correo: Annotated[str, Field(max_length=LARGO_CORREO)] | None = None
    nombre: Annotated[str, Field(max_length=LARGO_NOMBRE)] | None = None
    rol: RolCuenta | None = None
    dependencia: Annotated[str, Field(max_length=LARGO_DEPENDENCIA)] | None = None


class MensajeRespuesta(BaseModel):
    mensaje: str


class ClaveTemporalRespuesta(BaseModel):
    """``{ clave, mensaje }`` (contratos :274). La clave se entrega en persona; no se guarda en ningún lado."""

    clave: str
    mensaje: str


class CambioCuentaEntrada(BaseModel):
    """``Pick<Cuenta, 'rol' | 'dependencia_id' | 'activo'>`` (contratos :276); el id va en la dirección."""

    model_config = ConfigDict(extra="forbid")

    rol: RolCuenta
    dependencia_id: Annotated[int, Field(ge=1, le=9_223_372_036_854_775_807)] | None
    activo: bool


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioCuentasBd:
    return RepositorioCuentasBd(transacciones_de(request, sesion_de(contexto)))


def _gestion(request: Request, contexto: ContextoAcceso) -> GestionCuentasServidor:
    return GestionCuentasServidor(funciones_de_la_app(request), usuario_funciones(contexto))


@router.get("", response_model=list[CuentaRespuesta], summary="Todas las cuentas, por correo (solo admin)")
async def lista(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> list[CuentaRespuesta]:
    return [
        CuentaRespuesta(
            id=c.id, email=c.email, nombre=c.nombre, rol=c.rol, dependencia_id=c.dependencia_id, activo=c.activo
        )
        for c in await casos.lista(_repositorio(request, contexto))
    ]


@router.post(
    "/acciones",
    response_model=MensajeRespuesta,
    summary="Invitar, preparar, activar, desactivar, cambiar el correo o reenviar el enlace (solo admin)",
)
async def gestionar(
    request: Request,
    response: Response,
    cuerpo: AccionEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)],
) -> MensajeRespuesta:
    datos = cuerpo.model_dump(exclude_unset=True, exclude_none=True, exclude={"accion"}, mode="json")
    mensaje = await casos.gestionar(_gestion(request, contexto), cuerpo.accion, datos)
    response.headers.update(SIN_CACHE)
    return MensajeRespuesta(mensaje=mensaje)


@router.post(
    "/{cuenta_id}/clave-temporal",
    response_model=ClaveTemporalRespuesta,
    summary="Pone una clave temporal a una cuenta para entregarla en persona (solo admin)",
)
async def clave_temporal(
    request: Request,
    response: Response,
    cuenta_id: UUID,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)],
) -> ClaveTemporalRespuesta:
    clave, mensaje = await casos.clave_temporal(_gestion(request, contexto), str(cuenta_id))
    response.headers.update(SIN_CACHE)  # la respuesta lleva una contraseña: ningún intermediario la guarda
    return ClaveTemporalRespuesta(clave=clave, mensaje=mensaje)


@router.patch(
    "/{cuenta_id}",
    status_code=204,
    response_class=Response,
    summary="Cambia rol, dependencia o estado de una cuenta (solo admin; activar pasa por la acción «activar»)",
)
async def guardar(
    request: Request,
    cuenta_id: UUID,
    cuerpo: CambioCuentaEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)],
) -> Response:
    cambio = CambioCuenta(id=str(cuenta_id), rol=cuerpo.rol, dependencia_id=cuerpo.dependencia_id, activo=cuerpo.activo)
    await casos.guardar(_repositorio(request, contexto), cambio, sesion_de(contexto).sub)
    return Response(status_code=204)
