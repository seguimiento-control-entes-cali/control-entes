"""Rutas de ``planes`` (B-36, parte 1 de 4: LECTURA; DISENO_BACKEND §11, «planes», y §19).

Ruta → contrato de la 3.0 → roles (fuente):

* ``GET /datos`` → ``datos()`` (``frontend/src/datos/contratos/index.ts:308-309``) → cualquier rol activo; filas por
  las políticas de lectura de cada tabla (ver ``infraestructura/repositorio_bd.py``);
* ``GET ""`` → solo los planes visibles (no está en el contrato de la 3.0; para las partes 2 a 4 y para la conexión
  por grupos) → cualquier rol activo; ``pm_planes_read`` (``28:196-203``);
* ``GET /{plan_id}`` → un plan con lo suyo (tampoco está en el contrato) → cualquier rol activo; 404 si no existe o la
  RLS no lo deja ver.

Las respuestas llevan TODAS las columnas de cada tabla (como ``select *`` de la 3.0) con los tipos de
``supabase/huella_esquema.json``; ``extra="forbid"`` hace que una columna nueva sin revisar falle en vez de colarse.
``v19``, ``v20``, ``v28`` y ``v31`` (la 3.0 los averigua preguntando por una columna, ``index.ts:596-615``) son
siempre ``true``: el backend trabaja sobre el esquema conocido de los scripts 01 a 47 (``core/esquema_conocido.py``;
``tests/integracion/test_esquema_conocido_en_bd.py`` comprueba que la base lo tiene), que ya incluye 19, 20, 28 y 31.
``traslados`` nunca es ``null``: la tabla existe (script 18) y a la dependencia la RLS le da una lista vacía.
"""

from __future__ import annotations

from typing import Annotated, Any, Final
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict

from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, sesion_de
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.planes.aplicacion import casos
from control_entes.modules.planes.dominio.modelos import Fila, Relacionados
from control_entes.modules.planes.infraestructura.repositorio_bd import RepositorioPlanesBd

router = APIRouter(prefix="/api/v1/planes", tags=["planes"])

# Ver el docstring: el esquema que el backend acepta ya tiene los scripts 19, 20, 28 y 31.
SCRIPTS_19_20_28_31: Final = True


class PlanRespuesta(BaseModel):
    """Fila de ``public.pm_planes`` con TODAS sus columnas (como ``select *`` de la 3.0)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    contraloria: str
    created_at: str
    created_by: str | None
    direccion_tecnica: str
    ejercicio: str
    ente_id: int | None
    entidad: str
    estado: str
    eval_cgsc_fecha: str | None
    fecha_informe: str | None
    fecha_radicacion_informe: str | None
    fecha_suscripcion: str
    formato: str
    id: str
    modalidad: str
    nit: str
    numero_informe: str
    observaciones: str
    ordenador_gasto: str
    periodo_auditado: str
    plan_origen_id: str | None
    puntaje_cgsc: float | None
    radicado_orfeo: str
    representante_legal: str
    requerimiento_id: str | None
    resolucion: str
    tipo_ejercicio: str
    updated_at: str
    vigencia_pvcft: str


class HallazgoRespuesta(BaseModel):
    """Fila de ``public.pm_hallazgos`` con TODAS sus columnas (como ``select *`` de la 3.0)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    causa: str
    causa_detalle: Any
    causa_documento: str
    causa_metodo: str
    causa_raiz: str
    connotaciones: list[str]
    created_at: str
    cuantia: float | None
    dependencia_id: int | None
    dependencia_texto: str
    descripcion: str
    efecto: str
    eval_cgsc: str
    eval_cgsc_fecha: str | None
    eval_cgsc_obs: str
    formulacion_enviado_at: str | None
    formulacion_enviado_por: str
    formulacion_enviado_uid: str | None
    formulacion_estado: str
    formulacion_obs: str
    formulacion_revisado_at: str | None
    formulacion_revisado_por: str
    id: str
    macroproceso: str
    numero: str
    orden: int
    plan_id: str
    sia_cargado_at: str | None
    updated_at: str


class AccionRespuesta(BaseModel):
    """Fila de ``public.pm_acciones`` con TODAS sus columnas (como ``select *`` de la 3.0)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    accion: str
    actividad: str
    avance: float
    cal_cumplimiento: int | None
    cal_efectividad: int | None
    cantidad: float
    created_at: str
    daci_fecha: str | None
    daci_observacion: str
    daci_por: str
    daci_verificacion: str | None
    dependencia_id: int | None
    fecha_corte: str | None
    fecha_fin: str
    fecha_fin_original: str | None
    fecha_inicio: str
    fuente_verificacion: str
    hallazgo_id: str
    id: str
    lugar_verificacion: str
    meta: str
    obs_ci: str
    obs_ci_at: str | None
    obs_ci_estado: str
    orden: int
    plan_id: str
    proposito: str
    responsable: str
    unidad_medida: str
    updated_at: str


class AvanceRespuesta(BaseModel):
    """Fila de ``public.pm_avances`` con TODAS sus columnas (como ``select *`` de la 3.0)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    accion_id: str
    cantidad: float
    created_at: str
    dependencia_id: int | None
    descripcion: str
    estado: str
    fecha_corte: str
    id: str
    observacion: str
    plan_id: str
    radicado_orfeo: str
    reportado_email: str
    reportado_por: str | None
    revisado_at: str | None
    revisado_email: str
    revisado_por: str | None
    soporte_hash: str | None
    soporte_path: str | None


class TrasladoRespuesta(BaseModel):
    """Fila de ``public.pm_traslados`` con TODAS sus columnas (como ``select *`` de la 3.0)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    created_at: str
    created_by: str | None
    destino: str
    estado: str
    fecha: str | None
    hallazgo_id: str
    id: str
    observaciones: str
    plan_id: str
    radicado: str
    tipo: str
    updated_at: str


class ProrrogaRespuesta(BaseModel):
    """Fila de ``public.pm_prorrogas`` con TODAS sus columnas (como ``select *`` de la 3.0)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    accion_id: str | None
    corte: str | None
    created_at: str
    created_by: str | None
    estado: str
    fecha_nueva: str
    fecha_respuesta: str | None
    fecha_solicitud: str
    fecha_vencimiento_anterior: str
    id: str
    observaciones: str
    plan_id: str
    radicado_respuesta: str
    radicado_solicitud: str
    tipo: str
    updated_at: str


class InformeAvanceRespuesta(BaseModel):
    """Fila de ``public.pm_informes_avance`` con TODAS sus columnas (como ``select *`` de la 3.0)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    corte: str
    created_at: str
    created_by: str | None
    documento_id: str | None
    fecha_envio: str
    id: str
    observaciones: str
    plan_id: str
    radicado_orfeo: str


class DocumentoArchivoRespuesta(BaseModel):
    """Fila de ``public.archivo_documentos`` con TODAS sus columnas (como ``select *`` de la 3.0)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    created_at: str
    eliminado_at: str | None
    eliminado_por: str | None
    id: str
    mime: str
    nombre: str
    observaciones: str
    path: str
    plan_id: str | None
    radicado_orfeo: str
    requerimiento_id: str | None
    sha256: str
    subido_email: str
    subido_por: str | None
    tamano: int
    tipo: str


class DatosPlanesRespuesta(BaseModel):
    """``DatosPlanes`` de la 3.0 (``frontend/src/dominio/planes.ts:167-185``)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    planes: list[PlanRespuesta]
    hallazgos: list[HallazgoRespuesta]
    acciones: list[AccionRespuesta]
    avances: list[AvanceRespuesta]
    traslados: list[TrasladoRespuesta]
    v19: bool
    v20: bool
    v28: bool
    v31: bool
    prorrogas: list[ProrrogaRespuesta]
    informes: list[InformeAvanceRespuesta]
    documentos: list[DocumentoArchivoRespuesta]


class PlanDetalleRespuesta(BaseModel):
    """Un plan con lo suyo que el usuario puede ver."""

    model_config = ConfigDict(extra="forbid", strict=True)

    plan: PlanRespuesta
    hallazgos: list[HallazgoRespuesta]
    acciones: list[AccionRespuesta]
    avances: list[AvanceRespuesta]
    traslados: list[TrasladoRespuesta]
    prorrogas: list[ProrrogaRespuesta]
    informes: list[InformeAvanceRespuesta]
    documentos: list[DocumentoArchivoRespuesta]


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioPlanesBd:
    return RepositorioPlanesBd(transacciones_de(request, sesion_de(contexto)))


def _relacionados(r: Relacionados) -> dict[str, Any]:
    return {
        "hallazgos": [HallazgoRespuesta.model_validate(f) for f in r.hallazgos],
        "acciones": [AccionRespuesta.model_validate(f) for f in r.acciones],
        "avances": [AvanceRespuesta.model_validate(f) for f in r.avances],
        "traslados": [TrasladoRespuesta.model_validate(f) for f in r.traslados],
        "prorrogas": [ProrrogaRespuesta.model_validate(f) for f in r.prorrogas],
        "informes": [InformeAvanceRespuesta.model_validate(f) for f in r.informes],
        "documentos": [DocumentoArchivoRespuesta.model_validate(f) for f in r.documentos],
    }


def _planes(filas: list[Fila]) -> list[PlanRespuesta]:
    return [PlanRespuesta.model_validate(f) for f in filas]


@router.get("/datos", response_model=DatosPlanesRespuesta, summary="Todo lo de los planes que el usuario puede ver")
async def datos(request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]) -> DatosPlanesRespuesta:
    leidos = await casos.datos(_repositorio(request, contexto))
    return DatosPlanesRespuesta(
        planes=_planes(leidos.planes),
        v19=SCRIPTS_19_20_28_31,
        v20=SCRIPTS_19_20_28_31,
        v28=SCRIPTS_19_20_28_31,
        v31=SCRIPTS_19_20_28_31,
        **_relacionados(leidos.relacionados),
    )


@router.get("", response_model=list[PlanRespuesta], summary="Planes que el usuario puede ver")
async def planes(request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]) -> list[PlanRespuesta]:
    return _planes(await casos.planes(_repositorio(request, contexto)))


@router.get("/{plan_id}", response_model=PlanDetalleRespuesta, summary="Un plan con lo suyo que el usuario puede ver")
async def detalle(
    request: Request, plan_id: UUID, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> PlanDetalleRespuesta:
    leido = await casos.detalle(_repositorio(request, contexto), str(plan_id))
    return PlanDetalleRespuesta(plan=PlanRespuesta.model_validate(leido.plan), **_relacionados(leido.relacionados))
