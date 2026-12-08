"""Rutas de ``directorio`` (B-31; DISENO_BACKEND §11, «directorio»).

Ruta → contrato de la 3.0 (``frontend/src/datos/contratos/index.ts``) → roles (fuente):

* ``GET /organismos`` → ``organismos()`` (:151) → cualquier rol; filas por ``hist_read`` (``03_historico.sql:44-48``);
* ``GET /responsables`` → ``responsables()`` (:152) → cualquier rol; filas por ``dir_read``
  (``04_directorio_notificaciones.sql:36-38``);
* ``PUT /responsables`` → ``guardar(r)`` (:154) → admin y alcalde (``dir_ins``, ``dir_upd``: ``04:39-40``).

``PUT /responsables`` crea o actualiza (la clave es dependencia + cargo, ``04:15``): responde 204 en los dos casos. Si
la base rechaza los datos (dependencia inexistente, celular, correo o nombre incompleto: ``07_correo_institucional.sql``
líneas 26-41) responde 422 con el MISMO texto de la base; celular o correo repetidos, 409.

B-38 (decisión C0 de Erika, 5-dic-2026): ``GET /responsables`` entrega el celular completo a admin, alcalde y control
interno, y a secretario y enlace solo los últimos 4 dígitos (``shared/enmascarado.celular_para_rol``). Escribir el
directorio sigue siendo solo de admin y alcalde, que reciben el número completo (no vuelve a la base un número oculto).
"""

from __future__ import annotations

from typing import Annotated, Final

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.directorio.aplicacion import casos
from control_entes.modules.directorio.dominio.modelos import Responsable
from control_entes.modules.directorio.infraestructura.repositorio_bd import RepositorioDirectorioBd
from control_entes.shared.enmascarado import celular_texto_para_rol

router = APIRouter(prefix="/api/v1/directorio", tags=["directorio"])

LARGO_MAXIMO: Final = 500  # defensa contra cuerpos enormes (la base no limita el largo de estas columnas)
Texto = Annotated[str, Field(max_length=LARGO_MAXIMO)]


class OrganismoRespuesta(BaseModel):
    """``Organismo`` de la 3.0 (``frontend/src/dominio/directorio.ts:7-11``)."""

    nombre: str
    nivel: str


class ResponsableDirectorio(BaseModel):
    """``Responsable`` de la 3.0 (``frontend/src/dominio/directorio.ts:12-19``), de ida y de vuelta."""

    model_config = ConfigDict(extra="forbid")

    organismo: Texto
    cargo: Texto
    nombre: Texto
    telefono: Texto
    correo: Texto


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioDirectorioBd:
    return RepositorioDirectorioBd(transacciones_de(request, sesion_de(contexto)))


@router.get(
    "/organismos",
    response_model=list[OrganismoRespuesta],
    summary="Dependencias del histórico con su tipo (las que el usuario puede ver)",
)
async def organismos(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> list[OrganismoRespuesta]:
    return [
        OrganismoRespuesta(nombre=o.nombre, nivel=o.nivel)
        for o in await casos.organismos(_repositorio(request, contexto))
    ]


@router.get(
    "/responsables",
    response_model=list[ResponsableDirectorio],
    summary="Responsables del directorio del gabinete (las filas que el usuario puede ver)",
)
async def responsables(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> list[ResponsableDirectorio]:
    return [
        ResponsableDirectorio(
            organismo=r.organismo,
            cargo=r.cargo,
            nombre=r.nombre,
            telefono=celular_texto_para_rol(r.telefono, contexto.rol),
            correo=r.correo,
        )
        for r in await casos.responsables(_repositorio(request, contexto))
    ]


@router.put(
    "/responsables",
    status_code=204,
    response_class=Response,
    summary="Crea o actualiza el responsable de una dependencia y cargo (Super administrador y Despacho)",
)
async def guardar(
    request: Request,
    cuerpo: ResponsableDirectorio,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.ALCALDE)],
) -> Response:
    await casos.guardar(
        _repositorio(request, contexto),
        Responsable(
            organismo=cuerpo.organismo,
            cargo=cuerpo.cargo,
            nombre=cuerpo.nombre,
            telefono=cuerpo.telefono,
            correo=cuerpo.correo,
        ),
    )
    return Response(status_code=204)
