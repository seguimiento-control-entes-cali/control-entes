"""Rutas de ``cruces`` (B-33; DISENO_BACKEND §11, «actividad y cruces»).

Ruta → contrato de la 3.0 (``frontend/src/datos/contratos/index.ts``) → roles (fuente):

* ``GET /temas`` → ``temasManuales()`` (:225) → cualquier rol (``tema_read``, ``08_cruces_temas.sql:58``);
* ``GET /revisiones`` → ``revisiones()`` (:227) → cualquier rol (``cruce_read``, ``08:60``);
* ``PUT /temas`` → ``guardarTema(llave, tema)`` (:229) → admin, alcalde, control interno (``tema_write``, ``08:59``);
* ``PUT /revisiones`` → ``guardarRevision(clave, estado, nota)`` (:231) → supervisión (``cruce_write``, ``08:61``).

DIFERENCIA A PROPÓSITO con DISENO §11 (que decía ``PUT /cruces/temas/{llave}``): la llave y la clave van en el CUERPO,
no en la ruta. La llave de una fila es ``vigencia|ORFEO|radicado del ente|dependencia`` (``08:15``) y el radicado del
ente es texto libre (``12_operativo_desde_historico.sql:21-22``): puede traer «/», «?» o «#», que en una ruta cambian lo
que se pide. En el cuerpo viaja tal cual. Texto vacío = borrar la decisión (como la 3.0, ``index.ts:1095-1103``);
responde 204 en los dos casos. Un tema o estado que la base no acepta → 422.
"""

from __future__ import annotations

from typing import Annotated, Final

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.cruces.aplicacion import casos
from control_entes.modules.cruces.infraestructura.repositorio_bd import RepositorioCrucesBd

router = APIRouter(prefix="/api/v1/cruces", tags=["cruces"])

LARGO_LLAVE: Final = 2_000  # vigencia|ORFEO|radicado|dependencia: textos del Excel
LARGO_MAXIMO: Final = 500
LARGO_NOTA: Final = 5_000
SUPERVISION: Final = (Rol.ADMIN, Rol.ALCALDE, Rol.CONTROL_INTERNO)

Llave = Annotated[str, Field(min_length=1, max_length=LARGO_LLAVE)]


class TemaManualRespuesta(BaseModel):
    """``TemaManual`` de la 3.0 (``frontend/src/dominio/cruces.ts:22-26``)."""

    tema: str
    usuario: str | None
    ts: str


class RevisionCruceRespuesta(BaseModel):
    """``RevisionCruce`` de la 3.0 (``cruces.ts:28-33``)."""

    estado: str
    nota: str
    usuario: str | None
    ts: str


class TemaEntrada(BaseModel):
    """``guardarTema(llave, tema)``; ``tema`` vacío = vuelve al automático."""

    model_config = ConfigDict(extra="forbid")

    llave: Llave
    tema: Annotated[str, Field(max_length=LARGO_MAXIMO)]


class RevisionEntrada(BaseModel):
    """``guardarRevision(clave, estado, nota = '')``; ``estado`` vacío = quita la revisión."""

    model_config = ConfigDict(extra="forbid")

    clave: Llave
    estado: Annotated[str, Field(max_length=LARGO_MAXIMO)]
    nota: Annotated[str, Field(max_length=LARGO_NOTA)] = ""


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioCrucesBd:
    return RepositorioCrucesBd(transacciones_de(request, sesion_de(contexto)))


@router.get(
    "/temas",
    response_model=dict[str, TemaManualRespuesta],
    summary="Temas corregidos a mano, por llave de fila",
)
async def temas(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> dict[str, TemaManualRespuesta]:
    return {
        llave: TemaManualRespuesta(tema=t.tema, usuario=t.usuario, ts=t.ts)
        for llave, t in (await casos.temas(_repositorio(request, contexto))).items()
    }


@router.get(
    "/revisiones",
    response_model=dict[str, RevisionCruceRespuesta],
    summary="Cruces confirmados o descartados, por clave del cruce",
)
async def revisiones(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> dict[str, RevisionCruceRespuesta]:
    return {
        clave: RevisionCruceRespuesta(estado=r.estado, nota=r.nota, usuario=r.usuario, ts=r.ts)
        for clave, r in (await casos.revisiones(_repositorio(request, contexto))).items()
    }


@router.put(
    "/temas",
    status_code=204,
    response_class=Response,
    summary="Guarda el tema de un requerimiento; vacío = vuelve al automático (supervisión)",
)
async def guardar_tema(
    request: Request, cuerpo: TemaEntrada, contexto: Annotated[ContextoAcceso, acceso_roles(*SUPERVISION)]
) -> Response:
    await casos.guardar_tema(_repositorio(request, contexto), cuerpo.llave, cuerpo.tema)
    return Response(status_code=204)


@router.put(
    "/revisiones",
    status_code=204,
    response_class=Response,
    summary="Confirma o descarta un cruce; vacío = quita la revisión (supervisión)",
)
async def guardar_revision(
    request: Request, cuerpo: RevisionEntrada, contexto: Annotated[ContextoAcceso, acceso_roles(*SUPERVISION)]
) -> Response:
    await casos.guardar_revision(_repositorio(request, contexto), cuerpo.clave, cuerpo.estado, cuerpo.nota)
    return Response(status_code=204)
