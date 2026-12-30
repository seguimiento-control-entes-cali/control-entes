"""Rutas de ``planes`` (B-36, partes 1 y 2 de 4: LECTURA y ESCRITURAS de plan, hallazgo, acción y traslado;
DISENO_BACKEND §11, «planes», y §19; las escrituras, al final de este archivo y en ``docs/backend/B36_PLANES.md`` §2).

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
siempre ``true``, y ``v43`` también: la escritura del plan acepta el firmante del script 43. El backend trabaja
sobre el esquema conocido de los scripts 01 a 48 (``core/esquema_conocido.py``;
``tests/integracion/test_esquema_conocido_en_bd.py`` comprueba que la base lo tiene), que ya incluye 19, 20, 28 y 31, y
lee las columnas del 43 (quién firmó): la base a la que se conecte debe tener el 43.
``traslados`` nunca es ``null``: la tabla existe (script 18) y a la dependencia la RLS le da una lista vacía.
"""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Final
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel, ConfigDict

from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.planes.api.esquemas_escritura import (
    AccionCambios,
    AccionNueva,
    Guardado,
    HallazgoCambios,
    HallazgoNuevo,
    MotivoEliminacion,
    PlanCambios,
    PlanNuevo,
    TrasladoCambios,
    TrasladoNuevo,
    recibidos,
)
from control_entes.modules.planes.api.rutas_parte4 import router as router_parte4
from control_entes.modules.planes.aplicacion import casos, escrituras
from control_entes.modules.planes.dominio.escrituras import Tipo
from control_entes.modules.planes.dominio.modelos import Fila, Relacionados
from control_entes.modules.planes.infraestructura.escrituras_bd import RepositorioEscrituraPlanesBd
from control_entes.modules.planes.infraestructura.repositorio_bd import RepositorioPlanesBd

router = APIRouter(prefix="/api/v1/planes", tags=["planes"])
# B-36 parte 4: ANTES de ``GET /{plan_id}`` para que ``GET /papelera`` no se tome como el id de un plan.
router.include_router(router_parte4)

# Ver el docstring: el esquema que el backend acepta ya tiene los scripts 19, 20, 28 y 31.
SCRIPTS_19_20_28_31: Final = True
# Script 43: el backend LEE quién firmó el plan y su escritura (ACTUALIZAR_PLAN) acepta suscrito_nombre y suscrito_cargo
# (validación del 8-dic-2026); con true la 3.0 los pide y los manda (docs/backend/SCRIPT_43.md §4 y §8).
ESCRIBE_FIRMANTE_43: Final = True
# Script 51: el backend lee plan_firmado_doc_id y carga el plan firmado (POST /{plan_id}/plan-firmado); con true la 3.0
# muestra «En firmas (dependencia)» y exige las dos firmas (docs/backend/SCRIPT_51.md §4).
CARGA_PLAN_FIRMADO_51: Final = True
# Script 60: el backend lee quién cerró el plan y por qué (cierre_*), su escritura acepta cierre_motivo y elimina con
# motivo (POST …/eliminacion); con true la 3.0 pide el motivo (docs/backend/SCRIPT_60.md §3).
MOTIVO_60: Final = True


class PlanRespuesta(BaseModel):
    """Fila de ``public.pm_planes`` con TODAS sus columnas (como ``select *`` de la 3.0)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    cierre_at: str | None
    cierre_motivo: str | None
    cierre_por: str | None
    cierre_por_email: str | None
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
    plan_firmado_doc_id: str | None
    plan_origen_id: str | None
    puntaje_cgsc: float | None
    radicado_orfeo: str
    representante_legal: str
    requerimiento_id: str | None
    resolucion: str
    suscripcion_registrada_at: str | None
    suscripcion_registrada_uid: str | None
    suscrito_cargo: str
    suscrito_nombre: str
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
    v43: bool
    v51: bool
    v60: bool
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
        v43=ESCRIBE_FIRMANTE_43,
        v51=CARGA_PLAN_FIRMADO_51,
        v60=MOTIVO_60,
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


# --- B-36, parte 2: escrituras de plan, hallazgo, acción y traslado ---------------------------------------------------
# Contrato de la 3.0: guardar / eliminar / eliminarPlan (frontend/src/datos/contratos/index.ts:311-319). Cada ruta lleva
# los roles de la POLÍTICA de la base de esa operación (defensa en profundidad, no la única barrera): la base decide con
# sus políticas y disparadores (dominio/escrituras.py). Crear responde 201 con el id; actualizar, 200 con el id;
# eliminar, 204. Una fila que el usuario no ve: 404; una que ve pero no puede cambiar: 403.
#
# Roles por operación (fuente):
# * plan: crear y actualizar admin y control interno (pm_planes_ins/upd, 39:105-109); eliminar, los mismos
#   (pm_eliminar_plan, 19:154-156);
# * hallazgo: crear y eliminar admin y control interno (pm_hall_ins/del, 39:110-113); actualizar también secretario y
#   enlace (pm_hall_upd, 28:230-234);
# * acción: crear y actualizar admin, control interno, secretario y enlace (pm_acc_ins/upd, 28:244-256); eliminar admin,
#   secretario y enlace (pm_acc_del, 39:96-100);
# * traslado: admin y control interno (pm_tras_write, 18:35-37).
_SUPERVISA: Final = (Rol.ADMIN, Rol.CONTROL_INTERNO)
_FORMULA: Final = (Rol.ADMIN, Rol.CONTROL_INTERNO, Rol.SECRETARIO, Rol.ENLACE)
_BORRA_ACCION: Final = (Rol.ADMIN, Rol.SECRETARIO, Rol.ENLACE)


def _escrituras(request: Request, contexto: ContextoAcceso) -> RepositorioEscrituraPlanesBd:
    return RepositorioEscrituraPlanesBd(transacciones_de(request, sesion_de(contexto)))


async def _crear(request: Request, contexto: ContextoAcceso, tipo: Tipo, cuerpo: BaseModel) -> Guardado:
    return Guardado(id=await escrituras.crear(_escrituras(request, contexto), tipo, recibidos(cuerpo)))


async def _actualizar(
    request: Request,
    contexto: ContextoAcceso,
    tipo: Tipo,
    registro: UUID,
    cuerpo: BaseModel,
    version: datetime | None = None,
) -> Guardado:
    hecho = await escrituras.actualizar(_escrituras(request, contexto), tipo, str(registro), recibidos(cuerpo), version)
    return Guardado(id=hecho)


# Ediciones a la vez (PR #254): el ``updated_at`` que tenía el registro al abrir el formulario. Va en la dirección
# (es una fecha, AD-34) y no en el cuerpo, que solo trae columnas. Sin ella se guarda como siempre; con ella, si otra
# persona cambió el registro después, 409 con el texto de la 3.0 y no se guarda nada.
Version = Annotated[
    datetime | None,
    Query(
        description=(
            "`updated_at` del registro cuando se abrió el formulario (ISO 8601 con zona). Si ya no coincide, no se "
            "guarda y responde 409"
        )
    ),
]


@router.post("", status_code=201, response_model=Guardado, summary="Crea un plan (admin, control interno)")
async def crear_plan(
    request: Request, cuerpo: PlanNuevo, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> Guardado:
    return await _crear(request, contexto, "plan", cuerpo)


@router.put("/{plan_id}", response_model=Guardado, summary="Actualiza un plan (admin, control interno)")
async def actualizar_plan(
    request: Request,
    plan_id: UUID,
    cuerpo: PlanCambios,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)],
    version: Version = None,
) -> Guardado:
    return await _actualizar(request, contexto, "plan", plan_id, cuerpo, version)


@router.delete(
    "/{plan_id}",
    status_code=204,
    response_class=Response,
    summary="Elimina un plan completo con pm_eliminar_plan (admin, control interno)",
)
async def eliminar_plan(
    request: Request, plan_id: UUID, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> Response:
    await escrituras.eliminar_plan(_escrituras(request, contexto), str(plan_id))
    return Response(status_code=204)


@router.post(
    "/{plan_id}/eliminacion",
    status_code=204,
    response_class=Response,
    summary="Elimina un plan completo con motivo (script 60; admin, control interno)",
)
async def eliminar_plan_con_motivo(
    request: Request,
    plan_id: UUID,
    cuerpo: MotivoEliminacion,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)],
) -> Response:
    await escrituras.eliminar_con_motivo(_escrituras(request, contexto), "plan", str(plan_id), cuerpo.motivo)
    return Response(status_code=204)


@router.post(
    "/hallazgos", status_code=201, response_model=Guardado, summary="Crea un hallazgo (admin, control interno)"
)
async def crear_hallazgo(
    request: Request, cuerpo: HallazgoNuevo, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> Guardado:
    return await _crear(request, contexto, "hall", cuerpo)


@router.put(
    "/hallazgos/{hallazgo_id}",
    response_model=Guardado,
    summary="Actualiza un hallazgo (admin, control interno, secretario, enlace; la base decide qué columnas)",
)
async def actualizar_hallazgo(
    request: Request,
    hallazgo_id: UUID,
    cuerpo: HallazgoCambios,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_FORMULA)],
    version: Version = None,
) -> Guardado:
    return await _actualizar(request, contexto, "hall", hallazgo_id, cuerpo, version)


@router.delete(
    "/hallazgos/{hallazgo_id}",
    status_code=204,
    response_class=Response,
    summary="Elimina un hallazgo con sus acciones (admin, control interno)",
)
async def eliminar_hallazgo(
    request: Request, hallazgo_id: UUID, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> Response:
    await escrituras.eliminar(_escrituras(request, contexto), "hall", str(hallazgo_id))
    return Response(status_code=204)


@router.post(
    "/hallazgos/{hallazgo_id}/eliminacion",
    status_code=204,
    response_class=Response,
    summary="Elimina un hallazgo con sus acciones y con motivo (script 60; admin, control interno)",
)
async def eliminar_hallazgo_con_motivo(
    request: Request,
    hallazgo_id: UUID,
    cuerpo: MotivoEliminacion,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)],
) -> Response:
    await escrituras.eliminar_con_motivo(_escrituras(request, contexto), "hall", str(hallazgo_id), cuerpo.motivo)
    return Response(status_code=204)


@router.post(
    "/acciones",
    status_code=201,
    response_model=Guardado,
    summary="Crea una acción (la base solo la deja a la dependencia del hallazgo)",
)
async def crear_accion(
    request: Request, cuerpo: AccionNueva, contexto: Annotated[ContextoAcceso, acceso_roles(*_FORMULA)]
) -> Guardado:
    return await _crear(request, contexto, "acc", cuerpo)


@router.put(
    "/acciones/{accion_id}",
    response_model=Guardado,
    summary="Actualiza una acción (admin, control interno, secretario, enlace; la base decide qué columnas)",
)
async def actualizar_accion(
    request: Request,
    accion_id: UUID,
    cuerpo: AccionCambios,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_FORMULA)],
    version: Version = None,
) -> Guardado:
    return await _actualizar(request, contexto, "acc", accion_id, cuerpo, version)


@router.delete(
    "/acciones/{accion_id}",
    status_code=204,
    response_class=Response,
    summary="Elimina una acción (admin, secretario, enlace; la base decide)",
)
async def eliminar_accion(
    request: Request, accion_id: UUID, contexto: Annotated[ContextoAcceso, acceso_roles(*_BORRA_ACCION)]
) -> Response:
    await escrituras.eliminar(_escrituras(request, contexto), "acc", str(accion_id))
    return Response(status_code=204)


@router.post(
    "/acciones/{accion_id}/eliminacion",
    status_code=204,
    response_class=Response,
    summary="Elimina una acción con motivo (script 60; admin, secretario, enlace; la base decide)",
)
async def eliminar_accion_con_motivo(
    request: Request,
    accion_id: UUID,
    cuerpo: MotivoEliminacion,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_BORRA_ACCION)],
) -> Response:
    await escrituras.eliminar_con_motivo(_escrituras(request, contexto), "acc", str(accion_id), cuerpo.motivo)
    return Response(status_code=204)


@router.post(
    "/traslados", status_code=201, response_model=Guardado, summary="Crea un traslado (admin, control interno)"
)
async def crear_traslado(
    request: Request, cuerpo: TrasladoNuevo, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> Guardado:
    return await _crear(request, contexto, "tras", cuerpo)


@router.put(
    "/traslados/{traslado_id}", response_model=Guardado, summary="Actualiza un traslado (admin, control interno)"
)
async def actualizar_traslado(
    request: Request,
    traslado_id: UUID,
    cuerpo: TrasladoCambios,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)],
) -> Guardado:
    return await _actualizar(request, contexto, "tras", traslado_id, cuerpo)


@router.delete(
    "/traslados/{traslado_id}",
    status_code=204,
    response_class=Response,
    summary="Elimina un traslado (admin, control interno)",
)
async def eliminar_traslado(
    request: Request, traslado_id: UUID, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> Response:
    await escrituras.eliminar(_escrituras(request, contexto), "tras", str(traslado_id))
    return Response(status_code=204)
