"""Rutas de ``auditoria`` (B-25; DISENO_BACKEND §11, «auditoria», y §6).

* ``GET /api/v1/auditoria/eventos`` → ``eventos()`` (``frontend/src/datos/contratos/index.ts:185``): supervisión
  (admin, alcalde, control interno), los mismos roles de la política ``audit_read``
  (``supabase/01_schema.sql:368-369``). Hoy una dependencia recibe 0 filas de la base; el backend le responde 403
  antes de tocarla.
* ``POST /api/v1/auditoria/verificar`` → ``verificar()`` (``contratos:187``): cualquier rol efectivo (la función exige
  ``current_rol()`` no nulo, ``01_schema.sql:257-259``), con LÍMITE DE FRECUENCIA por copia: una verificación por
  usuario cada ``INTERVALO_VERIFICACION_S`` y ``SIMULTANEAS_VERIFICACION`` a la vez. Valores PROVISIONALES, a medir en
  la prueba de carga (B-44); superarlo responde 429 con ``Retry-After``.
"""

from __future__ import annotations

import logging
from typing import Annotated, Any, Final

from fastapi import APIRouter, Request
from pydantic import BaseModel

from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.limite_frecuencia import Limitado, LimitadorFrecuencia, RegistroDeLimitadores
from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.registro import registrar
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.auditoria.aplicacion import casos
from control_entes.modules.auditoria.dominio.modelos import SinResultado
from control_entes.modules.auditoria.infraestructura.repositorio_bd import RepositorioAuditoriaBd

INTERVALO_VERIFICACION_S: Final = 30.0
SIMULTANEAS_VERIFICACION: Final = 1
_NOMBRE_LIMITADOR: Final = "auditoria.verificar"

router = APIRouter(prefix="/api/v1/auditoria", tags=["auditoria"])


class EventoRespuesta(BaseModel):
    """``EventoAuditoria`` de la 3.0 (``frontend/src/dominio/auditoria.ts:6-17``)."""

    id: int
    tabla: str
    accion: str
    registro_id: str
    usuario: str
    payload: Any
    cambios: Any
    prev_hash: str
    hash: str
    created_at: str


class VerificacionRespuesta(BaseModel):
    """``ResultadoVerificacion`` de la 3.0 (``frontend/src/dominio/auditoria.ts:18-22``)."""

    ok: bool
    total: int
    primer_id_roto: int | None


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioAuditoriaBd:
    return RepositorioAuditoriaBd(transacciones_de(request, sesion_de(contexto)))


def _limitador(request: Request) -> LimitadorFrecuencia:
    """Uno por aplicación (``app.state.limitadores``, lo crea ``main.crear_app``): por copia, como dice P-10."""
    registro: RegistroDeLimitadores = request.app.state.limitadores
    return registro.obtener(_NOMBRE_LIMITADOR, INTERVALO_VERIFICACION_S, SIMULTANEAS_VERIFICACION)


@router.get(
    "/eventos",
    response_model=list[EventoRespuesta],
    summary="Los 300 eventos más recientes de la pista de auditoría, del más nuevo al más antiguo",
)
async def eventos(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.ALCALDE, Rol.CONTROL_INTERNO)]
) -> list[EventoRespuesta]:
    return [
        EventoRespuesta(
            id=e.id,
            tabla=e.tabla,
            accion=e.accion,
            registro_id=e.registro_id,
            usuario=e.usuario,
            payload=e.payload,
            cambios=e.cambios,
            prev_hash=e.prev_hash,
            hash=e.hash,
            created_at=e.created_at,
        )
        for e in await casos.eventos(_repositorio(request, contexto))
    ]


@router.post(
    "/verificar",
    response_model=VerificacionRespuesta,
    summary="Comprueba toda la cadena de huellas SHA-256 (con límite de frecuencia)",
)
async def verificar(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> VerificacionRespuesta:
    sesion = sesion_de(contexto)
    try:
        async with _limitador(request).turno(sesion.sub):
            resultado = await casos.verificar(_repositorio(request, contexto))
    except Limitado as exc:
        registrar(logging.WARNING, "limite_de_frecuencia", ruta="/api/v1/auditoria/verificar", motivo=exc.motivo)
        detalle = (
            f"Ya pidió una verificación hace poco; espere {exc.espera_s} segundos."
            if exc.motivo == "por_usuario"
            else "Hay otra verificación en curso; intente de nuevo en unos segundos."
        )
        raise ErrorApi(429, detalle, Codigo.DEMASIADAS_SOLICITUDES, {"Retry-After": str(exc.espera_s)}) from exc
    except SinResultado as exc:
        raise ErrorApi(500, str(exc), Codigo.OTRO) from exc
    return VerificacionRespuesta(ok=resultado.ok, total=resultado.total, primer_id_roto=resultado.primer_id_roto)
