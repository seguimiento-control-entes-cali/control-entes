"""Rutas de ``identidad`` (B-24; DISENO_BACKEND §11, «identidad / auth / cuentas»).

* ``GET /api/v1/identidad/yo`` → ``miPerfil()`` (contratos:99): sesión válida, con cualquier ``aal`` (ver
  ``aplicacion/casos.py``).
* ``POST /api/v1/identidad/acceso`` → ``registrarAcceso()`` (contratos:100): cualquier rol efectivo (política
  ``acc_ins``, ``supabase/05_actividad_informes.sql:28``).

Las respuestas usan los nombres del contrato ``Perfil`` de la 3.0 (``frontend/src/datos/contratos/index.ts:89-96``).
"""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_sesion, sesion_de
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.identidad.aplicacion import casos
from control_entes.modules.identidad.dominio.modelos import RolNoValido
from control_entes.modules.identidad.infraestructura.repositorio_bd import RepositorioIdentidadBd

router = APIRouter(prefix="/api/v1/identidad", tags=["identidad"])


class PerfilRespuesta(BaseModel):
    """``Perfil`` de la 3.0: ``{ id, correo, nombre, rol, dependenciaId, activo }``."""

    id: str
    correo: str
    nombre: str
    rol: Literal["admin", "alcalde", "secretario", "enlace", "control_interno"]
    dependenciaId: int | None  # el nombre exacto del contrato TypeScript
    activo: bool


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioIdentidadBd:
    return RepositorioIdentidadBd(transacciones_de(request, sesion_de(contexto)))


@router.get(
    "/yo",
    response_model=PerfilRespuesta | None,
    summary="Perfil de quien tiene la sesión (null si no tiene perfil o la cuenta está inactiva)",
)
async def yo(request: Request, contexto: Annotated[ContextoAcceso, acceso_sesion()]) -> PerfilRespuesta | None:
    try:
        perfil = await casos.mi_perfil(_repositorio(request, contexto))
    except RolNoValido as exc:
        raise ErrorApi(403, str(exc), Codigo.SIN_PERMISO) from exc
    if perfil is None:
        return None
    return PerfilRespuesta(
        id=perfil.id,
        correo=perfil.correo,
        nombre=perfil.nombre,
        rol=perfil.rol,  # type: ignore[arg-type]  # ya validado por el caso de uso (ROLES_VALIDOS)
        dependenciaId=perfil.dependencia_id,
        activo=perfil.activo,
    )


@router.post(
    "/acceso",
    status_code=204,
    response_class=Response,
    summary="Registra el ingreso de quien tiene la sesión en public.accesos",
)
async def registrar_acceso(request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]) -> Response:
    await casos.registrar_acceso(_repositorio(request, contexto))
    return Response(status_code=204)
