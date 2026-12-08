"""Rutas de la PARTE 4 de ``planes`` (B-36: importación, papelera, prórrogas, informes semestrales, formulación y
SIA). Este ``router`` NO tiene prefijo: lo incluye ``rutas.py`` justo después de crear el suyo (prefijo
``/api/v1/planes``) y ANTES de ``GET /{plan_id}``, para que ``GET /papelera`` no la tome como el id de un plan.

Ruta → contrato de la 3.0 → roles de la ruta (= quién deja la BASE; defensa en profundidad, no la única barrera):

* ``POST /importaciones`` → ``importar`` → admin, control interno, secretario, enlace (``pm_importar``,
  39:281-283);
* ``GET /papelera`` → ``papelera`` → admin, control interno (``pm_papelera`` solo les da filas a ellos, 20:317);
* ``POST /papelera/{audit_id}/restauracion`` → ``restaurar`` → admin, control interno (``pm_restaurar``, 20:341-343);
* ``POST /prorrogas`` y ``PUT /prorrogas/{id}`` → ``guardar('pror', …)`` → admin, control interno (``pm_pror_write``,
  20:106-108; la guarda del 44 decide qué se escribe);
* ``POST /prorrogas/{id}/resolucion`` → ``resolverProrroga`` → admin, control interno (``pm_resolver_prorroga``,
  44:100-102: Control Interno registra; el Super administrador, de respaldo);
* ``POST /informes`` y ``PUT /informes/{id}`` → ``guardar('inf', …)`` → admin, control interno (``pm_inf_write``,
  20:243-245);
* ``GET /informes/buscar?contraloria=&numero=`` → ``buscarInforme`` → cualquier rol activo (``pm_buscar_informe``,
  39:263);
* ``POST /hallazgos/{id}/envio`` → ``enviarFormulacion`` → admin, secretario, enlace (``pm_enviar_formulacion``,
  36:113-115; la dependencia solo el suyo);
* ``POST /hallazgos/{id}/revision`` → ``revisarFormulacion`` → admin, control interno (``pm_revisar_formulacion``,
  40:259-261; H3-A: nadie revisa lo que él mismo envió, 40:268-272);
* ``POST /{plan_id}/sia`` → ``marcarSia`` → admin, control interno, secretario, enlace (``pm_marcar_sia``, 28:329-331).

Respuestas: crear e importar, 201 ``{"id"}``; actualizar, 200 ``{"id"}``; las funciones sin resultado, 204.
"""

from __future__ import annotations

from typing import Annotated, Final
from uuid import UUID

from fastapi import APIRouter, Path, Query, Request, Response

from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.planes.api.esquemas_escritura import Guardado, recibidos
from control_entes.modules.planes.api.esquemas_parte4 import (
    LARGO_BUSQUEDA,
    CargaPlanCuerpo,
    CargueSia,
    ElementoPapeleraRespuesta,
    InformeCambios,
    InformeEncontrado,
    InformeNuevo,
    ProrrogaCambios,
    ProrrogaNueva,
    ResolucionProrroga,
    Restaurado,
    RevisionFormulacion,
    SiaMarcado,
    carga_recibida,
)
from control_entes.modules.planes.aplicacion import parte4 as casos
from control_entes.modules.planes.dominio.parte4 import fecha_de
from control_entes.modules.planes.infraestructura.parte4_bd import RepositorioParte4Bd

router = APIRouter(tags=["planes"])

_SUPERVISA: Final = (Rol.ADMIN, Rol.CONTROL_INTERNO)
_EDITAN: Final = (Rol.ADMIN, Rol.CONTROL_INTERNO, Rol.SECRETARIO, Rol.ENLACE)
_ENVIAN: Final = (Rol.ADMIN, Rol.SECRETARIO, Rol.ENLACE)
_AUDIT_ID = Annotated[int, Path(ge=1, le=9_223_372_036_854_775_807)]  # bigint


def _repo(request: Request, contexto: ContextoAcceso) -> RepositorioParte4Bd:
    return RepositorioParte4Bd(transacciones_de(request, sesion_de(contexto)))


@router.post(
    "/importaciones",
    status_code=201,
    response_model=Guardado,
    summary="Importa un plan con hallazgos, acciones y avances (pm_importar; la base decide qué entra)",
)
async def importar(
    request: Request, cuerpo: CargaPlanCuerpo, contexto: Annotated[ContextoAcceso, acceso_roles(*_EDITAN)]
) -> Guardado:
    return Guardado(id=await casos.importar(_repo(request, contexto), carga_recibida(cuerpo)))


@router.get(
    "/papelera",
    response_model=list[ElementoPapeleraRespuesta],
    summary="Planes, hallazgos, acciones y traslados eliminados que se pueden restaurar (admin, control interno)",
)
async def papelera(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> list[ElementoPapeleraRespuesta]:
    filas = await casos.papelera(_repo(request, contexto))
    return [ElementoPapeleraRespuesta.model_validate({**f, "audit_id": str(f["audit_id"])}) for f in filas]


@router.post(
    "/papelera/{audit_id}/restauracion",
    response_model=Restaurado,
    summary="Restaura un elemento con lo que se eliminó junto con él (admin, control interno)",
)
async def restaurar(
    request: Request, audit_id: _AUDIT_ID, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> Restaurado:
    return Restaurado(resumen=await casos.restaurar(_repo(request, contexto), audit_id))


@router.post(
    "/prorrogas",
    status_code=201,
    response_model=Guardado,
    summary="Registra una solicitud de prórroga (admin, control interno; nace «solicitada»)",
)
async def crear_prorroga(
    request: Request, cuerpo: ProrrogaNueva, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> Guardado:
    return Guardado(id=await casos.crear(_repo(request, contexto), "pror", recibidos(cuerpo)))


@router.put(
    "/prorrogas/{prorroga_id}",
    response_model=Guardado,
    summary="Corrige una prórroga solicitada (admin, control interno; la guarda del script 44 decide qué cambia)",
)
async def actualizar_prorroga(
    request: Request,
    prorroga_id: UUID,
    cuerpo: ProrrogaCambios,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)],
) -> Guardado:
    hecho = await casos.actualizar(_repo(request, contexto), "pror", str(prorroga_id), recibidos(cuerpo))
    return Guardado(id=hecho)


@router.post(
    "/prorrogas/{prorroga_id}/resolucion",
    status_code=204,
    response_class=Response,
    summary="Registra la respuesta de la Contraloría a una prórroga (pm_resolver_prorroga; Control Interno)",
)
async def resolver_prorroga(
    request: Request,
    prorroga_id: UUID,
    cuerpo: ResolucionProrroga,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)],
) -> Response:
    fecha = fecha_de(cuerpo.fecha)  # antes de pedir la conexión: una fecha que no existe no llega a la base
    await casos.resolver_prorroga(_repo(request, contexto), str(prorroga_id), cuerpo.estado, cuerpo.radicado, fecha)
    return Response(status_code=204)


@router.post(
    "/informes",
    status_code=201,
    response_model=Guardado,
    summary="Registra un informe semestral de avance (admin, control interno)",
)
async def crear_informe(
    request: Request, cuerpo: InformeNuevo, contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)]
) -> Guardado:
    return Guardado(id=await casos.crear(_repo(request, contexto), "inf", recibidos(cuerpo)))


@router.get(
    "/informes/buscar",
    response_model=list[InformeEncontrado],
    summary="¿Ya se cargó un informe con ese número en esa contraloría? (pm_buscar_informe)",
)
async def buscar_informe(
    request: Request,
    contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()],
    contraloria: Annotated[str, Query(max_length=LARGO_BUSQUEDA)] = "",
    numero: Annotated[str, Query(max_length=LARGO_BUSQUEDA)] = "",
) -> list[InformeEncontrado]:
    filas = await casos.buscar_informe(_repo(request, contexto), contraloria, numero)
    return [InformeEncontrado.model_validate(f) for f in filas]


@router.put(
    "/informes/{informe_id}",
    response_model=Guardado,
    summary="Actualiza un informe semestral de avance (admin, control interno)",
)
async def actualizar_informe(
    request: Request,
    informe_id: UUID,
    cuerpo: InformeCambios,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)],
) -> Guardado:
    hecho = await casos.actualizar(_repo(request, contexto), "inf", str(informe_id), recibidos(cuerpo))
    return Guardado(id=hecho)


@router.post(
    "/hallazgos/{hallazgo_id}/envio",
    status_code=204,
    response_class=Response,
    summary="La dependencia envía el análisis de causa y las acciones a Control Interno (pm_enviar_formulacion)",
)
async def enviar_formulacion(
    request: Request, hallazgo_id: UUID, contexto: Annotated[ContextoAcceso, acceso_roles(*_ENVIAN)]
) -> Response:
    await casos.enviar_formulacion(_repo(request, contexto), str(hallazgo_id))
    return Response(status_code=204)


@router.post(
    "/hallazgos/{hallazgo_id}/revision",
    status_code=204,
    response_class=Response,
    summary="Control Interno valida o devuelve la formulación (pm_revisar_formulacion; nunca la propia)",
)
async def revisar_formulacion(
    request: Request,
    hallazgo_id: UUID,
    cuerpo: RevisionFormulacion,
    contexto: Annotated[ContextoAcceso, acceso_roles(*_SUPERVISA)],
) -> Response:
    await casos.revisar_formulacion(_repo(request, contexto), str(hallazgo_id), cuerpo.estado, cuerpo.observacion)
    return Response(status_code=204)


@router.post(
    "/{plan_id}/sia",
    response_model=SiaMarcado,
    summary="Registra la fecha del cargue en el SIA de los hallazgos validados (pm_marcar_sia)",
)
async def marcar_sia(
    request: Request, plan_id: UUID, cuerpo: CargueSia, contexto: Annotated[ContextoAcceso, acceso_roles(*_EDITAN)]
) -> SiaMarcado:
    fecha = fecha_de(cuerpo.fecha)
    n = await casos.marcar_sia(_repo(request, contexto), str(plan_id), fecha)
    return SiaMarcado(hallazgos=n)
