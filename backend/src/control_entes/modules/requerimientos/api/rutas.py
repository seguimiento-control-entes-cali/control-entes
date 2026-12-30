"""Rutas de ``requerimientos`` (B-35; DISENO_BACKEND §11, «requerimientos»).

Ruta → contrato de la 3.0 (``frontend/src/datos/contratos/index.ts:235-262``) → roles (fuente):

* ``GET ?vigencia=`` → ``lista`` (:237) → cualquier rol (``req_read``, ``01_schema.sql:354-357``: la base recorta
  a secretario y enlace a su dependencia);
* ``POST`` → ``crear`` (:239-247) → admin y enlace (``req_ins``, ``01:358-361``; el enlace solo en su dependencia);
* ``POST /{id}/cierre`` (ORFEO, fecha y PDF) → ``cerrar`` (:252-257) → admin, secretario y enlace
  (``cerrar_requerimiento``, ``22:99-101``; soportes_ins, ``01:395-396``);
* ``POST /{id}/escalamientos`` → ``escalar`` (:259) → admin, alcalde, control interno y enlace
  (``escalar_requerimiento``, ``44_prorrogas_y_escalar.sql:137-139``);
* ``POST /{id}/correccion`` → ``corregir`` → solo admin (``corregir_requerimiento``, script 62: exige además el
  código de verificación y el motivo; responde 204);
* ``POST /{id}/reapertura`` ``{motivo}`` → ``reabrir`` → solo admin (``reabrir_requerimiento``, script 63: exige
  además el código de verificación y el motivo; responde 204);
* ``POST /cierre-orfeo/revision`` ``{lineas}`` (solo lee) → ``revisarCierreOrfeo`` y ``POST /cierre-orfeo``
  ``{lineas, motivo}`` → ``cerrarConOrfeo`` → admin y control interno (``revisar_cierre_orfeo`` y
  ``cerrar_con_orfeo``, script 70, abiertos a Control Interno por el 71: cerrar con el radicado ORFEO de respuesta, sin
  PDF, con motivo, todo o nada);
* ``POST /orfeo/solicitudes`` → ``solicitarRevisionOrfeo`` y ``GET /orfeo/solicitudes/ultima`` →
  ``ultimaSolicitudOrfeo`` → admin y control interno (``solicitar_revision_orfeo`` y la política
  ``orfeo_solicitudes_leer``, script 71: el botón «Conectar con ORFEO» deja una solicitud en cola; la atiende el
  asistente, sin usuario, fuera de la API);
* ``POST /soportes/enlace`` ``{path}`` (solo lee) → ``urlSoporte`` (:261) → cualquier rol (``soportes_read``,
  ``46:81-91``).

Diferencias a propósito con la 3.0: los datos y el PDF viajan juntos en el cuerpo (``core/datos_y_archivo.py``)
y la ruta del PDF, que lleva el radicado, en el JSON de un ``POST``: nada de eso va en la dirección (AD-34); la huella
la calcula el servidor; la ruta del PDF sale del radicado y la vigencia LEÍDOS DE LA BASE (no los manda el
cliente). Crear responde 201 con el id; el cierre, ``{"hash": …}``; el enlace, ``{"url": …}``; escalar, 204.

B-38: el ``asunto`` de ``GET ?vigencia=`` pasa por la política del asunto (``shared/enmascarado``, ruta
``requerimientos.lista``). Mientras Erika no decida P-09 es la PARIDAD de hoy: todos los roles lo reciben completo.
"""

from __future__ import annotations

import time
from datetime import date
from typing import Annotated, Final, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from control_entes.core.almacen import almacen_de_la_app, ruta_valida, usuario_almacen
from control_entes.core.datos_y_archivo import documentar_subida, leer_datos_y_archivo
from control_entes.core.descargas import RegistroDescargasBd
from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.requerimientos.aplicacion import casos
from control_entes.modules.requerimientos.dominio.modelos import (
    MAXIMO_LINEAS_ORFEO,
    MENSAJE_PDF_GRANDE,
    MENSAJE_RUTA_INVALIDA,
    MOTIVO_MAXIMO,
    TAMANO_MAXIMO_SOPORTE,
    Canal,
    Correccion,
    NuevoRequerimiento,
    SoporteRecibido,
)
from control_entes.modules.requerimientos.infraestructura.repositorio_bd import RepositorioRequerimientosBd
from control_entes.modules.requerimientos.infraestructura.soportes_almacen import SoportesEnAlmacen
from control_entes.shared import enmascarado

router = APIRouter(prefix="/api/v1/requerimientos", tags=["requerimientos"])

# Tope de texto: defensa contra cuerpos enormes (la base no limita el largo del asunto).
LARGO_ASUNTO: Final = 5000
Vigencia = Annotated[int, Query(ge=1, le=9999, description="Año de la vigencia")]


class CierreEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    orfeo: Annotated[str, Field(max_length=40)] = ""
    fecha: Annotated[str, Field(max_length=10)] = ""
    tipo_archivo: Annotated[str, Field(max_length=255)] = ""


class SoportePedido(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    path: Annotated[str, Field(max_length=1024)] = ""


class RequerimientoRespuesta(BaseModel):
    """``Requerimiento`` de la 3.0 (``frontend/src/dominio/requerimientos.ts:8-26``), con sus mismos nombres."""

    id: str
    radicado: str
    vigencia: int
    ente_id: int
    dependencia_id: int
    asunto: str
    fecha_radicacion: str
    fecha_limite: str
    estado: Literal["abierto", "cerrado"]
    orfeo_salida: str | None
    fecha_cierre: str | None
    soporte_path: str | None
    soporte_hash: str | None
    escalado_at: str | None
    ente: str | None
    ente_sigla: str | None
    dependencia: str | None


class NuevoRequerimientoEntrada(BaseModel):
    """Cuerpo de ``crear`` (``contratos/index.ts:239-247``): todos obligatorios; campos desconocidos → 422.

    Las fechas aceptan "" para que la respuesta sea el mensaje de la 3.0 («Completa las fechas», requerimientos.ts:160).
    """

    model_config = ConfigDict(extra="forbid")

    radicado: Annotated[str, Field(max_length=40)]
    vigencia: Annotated[int, Field(ge=1, le=9999)]
    ente_id: Annotated[int, Field(ge=1, le=9_223_372_036_854_775_807)]
    dependencia_id: Annotated[int, Field(ge=1, le=9_223_372_036_854_775_807)]
    asunto: Annotated[str, Field(max_length=LARGO_ASUNTO)]
    fecha_radicacion: Annotated[str, Field(pattern=r"^$|^\d{4}-\d{2}-\d{2}$")]
    fecha_limite: Annotated[str, Field(pattern=r"^$|^\d{4}-\d{2}-\d{2}$")]


class CorreccionEntrada(BaseModel):
    """Cuerpo de ``corregir`` (script 62): los siete datos corregibles con su valor nuevo y el motivo. Campos
    desconocidos → 422: el estado de cierre, el ORFEO de salida, el PDF y la vigencia no se corrigen."""

    model_config = ConfigDict(extra="forbid")

    radicado: Annotated[str, Field(max_length=40)]
    ente_id: Annotated[int, Field(ge=1, le=9_223_372_036_854_775_807)]
    dependencia_id: Annotated[int, Field(ge=1, le=9_223_372_036_854_775_807)]
    asunto: Annotated[str, Field(max_length=LARGO_ASUNTO)]
    fecha_radicacion: Annotated[str, Field(pattern=r"^$|^\d{4}-\d{2}-\d{2}$")]
    fecha_limite: Annotated[str, Field(pattern=r"^$|^\d{4}-\d{2}-\d{2}$")]
    motivo: Annotated[str, Field(max_length=MOTIVO_MAXIMO + 200)]


class ReaperturaEntrada(BaseModel):
    """Cuerpo de ``reabrir`` (script 63): solo el motivo. Campos desconocidos → 422."""

    model_config = ConfigDict(extra="forbid")

    motivo: Annotated[str, Field(max_length=MOTIVO_MAXIMO + 200)]


class LineaCierreOrfeoEntrada(BaseModel):
    """Una línea de «Cerrar con ORFEO» (script 70): el requerimiento por su ORFEO de entrada o por su id, el radicado
    de respuesta y, si se conoce, la fecha de respuesta (AAAA-MM-DD; sin ella, hoy en Colombia). Los formatos los revisa
    la base (``revisar_cierre_orfeo``), que responde por qué no se puede cada línea. Campos desconocidos → 422."""

    model_config = ConfigDict(extra="forbid")

    entrada: Annotated[str, Field(max_length=60)] = ""
    id: Annotated[str, Field(max_length=60)] = ""
    salida: Annotated[str, Field(max_length=60)] = ""
    fecha: Annotated[str, Field(max_length=20)] = ""
    # Respondido como anexo, sin radicado de salida (30-dic-2026): salida = "SIN_RADICADO" y la nota de la línea
    nota: Annotated[str, Field(max_length=MOTIVO_MAXIMO + 200)] = ""


class RevisionCierreOrfeoEntrada(BaseModel):
    """Cuerpo de ``revisarCierreOrfeo`` (script 70). El tope de 200 líneas lo dice la base con su mensaje; aquí solo un
    techo de defensa."""

    model_config = ConfigDict(extra="forbid")

    lineas: Annotated[list[LineaCierreOrfeoEntrada], Field(max_length=MAXIMO_LINEAS_ORFEO + 1)]


class CierreOrfeoEntrada(RevisionCierreOrfeoEntrada):
    """Cuerpo de ``cerrarConOrfeo`` (script 70): las líneas y UN motivo para todas."""

    motivo: Annotated[str, Field(max_length=MOTIVO_MAXIMO + 200)]


class LineaRevisada(BaseModel):
    """Una línea de la respuesta de ``revisar_cierre_orfeo`` (mismos nombres que la base y la 3.0)."""

    linea: int
    entrada: str
    salida: str | None
    sin_radicado: bool
    nota: str | None
    fecha: str | None
    estado: str
    detalle: str
    id: str | None
    radicado: str | None
    vigencia: int | None
    ente: str | None
    dependencia: str | None
    asunto: str | None


class RevisionCierreOrfeoRespuesta(BaseModel):
    revisadas: int
    validas: int
    sin_radicado: int
    hoy: str
    lineas: list[LineaRevisada]


class CerradoConOrfeo(BaseModel):
    linea: int
    id: str
    radicado: str | None
    entrada: str
    salida: str | None
    sin_radicado: bool
    nota: str | None
    fecha: str


class CierreOrfeoRespuesta(BaseModel):
    cerrados: int
    sin_radicado: int
    requerimientos: list[CerradoConOrfeo]


class SolicitudOrfeoRespuesta(BaseModel):
    """Una fila de ``orfeo_solicitudes`` (script 71), con los mismos nombres que la base y la 3.0
    (``frontend/src/dominio/solicitud-orfeo.ts``)."""

    id: int
    pedido_por: str | None
    pedido_por_email: str
    rol: str
    pedido_at: str
    estado: Literal["pendiente", "en_curso", "terminada", "fallida"]
    iniciada_at: str | None
    terminada_at: str | None
    revisados: int | None
    cerrados: int | None
    nota: str | None


class SolicitudOrfeoPedida(SolicitudOrfeoRespuesta):
    """Respuesta de ``solicitar_revision_orfeo``: ``nueva`` es false si ya había una en cola o en curso."""

    nueva: bool


class UltimaSolicitudOrfeo(BaseModel):
    solicitud: SolicitudOrfeoRespuesta | None


class SolicitudOrfeoEntrada(BaseModel):
    """Cuerpo vacío de ``POST /orfeo/solicitudes``: la base toma quién pide de la sesión. Campos desconocidos → 422."""

    model_config = ConfigDict(extra="forbid")


class RequerimientoCreado(BaseModel):
    id: str


class CierreRespuesta(BaseModel):
    """``{ hash }`` del contrato (:257)."""

    hash: str


class EscalamientoEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    canal: Canal


class EnlaceSoporte(BaseModel):
    url: str


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioRequerimientosBd:
    return RepositorioRequerimientosBd(transacciones_de(request, sesion_de(contexto)))


def _soportes(request: Request, contexto: ContextoAcceso) -> SoportesEnAlmacen:
    return SoportesEnAlmacen(almacen_de_la_app(request), usuario_almacen(contexto))


def _descargas(request: Request, contexto: ContextoAcceso) -> RegistroDescargasBd:
    return RegistroDescargasBd(transacciones_de(request, sesion_de(contexto)))


def _dia(texto: str) -> date | None:
    """Fecha ``AAAA-MM-DD`` o ``None`` si viene vacía (la 3.0 responde «Completa las fechas», ``validarNuevo``)."""
    if not texto:
        return None
    try:
        return date.fromisoformat(texto)
    except ValueError as exc:
        raise ErrorApi(422, "Las fechas deben ser AAAA-MM-DD válidas.", Codigo.DATOS_INVALIDOS) from exc


@router.get("", response_model=list[RequerimientoRespuesta], summary="Requerimientos de una vigencia")
async def lista(
    request: Request, vigencia: Vigencia, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> list[RequerimientoRespuesta]:
    filas = await casos.lista(_repositorio(request, contexto), vigencia)
    return [
        RequerimientoRespuesta(
            id=r.id,
            radicado=r.radicado,
            vigencia=r.vigencia,
            ente_id=r.ente_id,
            dependencia_id=r.dependencia_id,
            asunto=enmascarado.POLITICA_ASUNTO_VIGENTE.asunto_texto_para(
                enmascarado.RutaAsunto.REQUERIMIENTOS_LISTA, contexto.rol, r.asunto
            ),
            fecha_radicacion=r.fecha_radicacion,
            fecha_limite=r.fecha_limite,
            estado=r.estado,
            orfeo_salida=r.orfeo_salida,
            fecha_cierre=r.fecha_cierre,
            soporte_path=r.soporte_path,
            soporte_hash=r.soporte_hash,
            escalado_at=r.escalado_at,
            ente=r.ente,
            ente_sigla=r.ente_sigla,
            dependencia=r.dependencia,
        )
        for r in filas
    ]


@router.post(
    "", status_code=201, response_model=RequerimientoCreado, summary="Registra un requerimiento (admin o enlace)"
)
async def crear(
    request: Request,
    cuerpo: NuevoRequerimientoEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.ENLACE)],
) -> RequerimientoCreado:
    nuevo = NuevoRequerimiento(
        radicado=cuerpo.radicado,
        vigencia=cuerpo.vigencia,
        ente_id=cuerpo.ente_id,
        dependencia_id=cuerpo.dependencia_id,
        asunto=cuerpo.asunto,
        fecha_radicacion=_dia(cuerpo.fecha_radicacion),
        fecha_limite=_dia(cuerpo.fecha_limite),
    )
    return RequerimientoCreado(id=await casos.crear(_repositorio(request, contexto), nuevo))


@router.post(
    "/{requerimiento_id}/cierre",
    response_model=CierreRespuesta,
    openapi_extra=documentar_subida(CierreEntrada, TAMANO_MAXIMO_SOPORTE, MENSAJE_PDF_GRANDE),
    summary="Cierra con ORFEO de salida, fecha de envío y PDF de soporte (admin, secretario, enlace)",
)
async def cerrar(
    request: Request,
    requerimiento_id: UUID,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.SECRETARIO, Rol.ENLACE)],
) -> CierreRespuesta:
    d, contenido = await leer_datos_y_archivo(request, CierreEntrada, TAMANO_MAXIMO_SOPORTE, MENSAJE_PDF_GRANDE)
    soporte = SoporteRecibido(contenido, d.tipo_archivo) if contenido else None
    huella = await casos.cerrar(
        _repositorio(request, contexto),
        _soportes(request, contexto),
        str(requerimiento_id),
        d.orfeo.strip(),
        d.fecha.strip(),
        soporte,
        lambda: time.time_ns() // 1_000_000,
    )
    return CierreRespuesta(hash=huella)


@router.post(
    "/{requerimiento_id}/escalamientos",
    status_code=204,
    response_class=Response,
    summary="Registra un escalamiento (admin, alcalde, control interno, enlace)",
)
async def escalar(
    request: Request,
    requerimiento_id: UUID,
    cuerpo: EscalamientoEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.ALCALDE, Rol.CONTROL_INTERNO, Rol.ENLACE)],
) -> Response:
    await casos.escalar(_repositorio(request, contexto), str(requerimiento_id), cuerpo.canal)
    return Response(status_code=204)


@router.post(
    "/{requerimiento_id}/correccion",
    status_code=204,
    response_class=Response,
    summary="Corrige un requerimiento mal registrado, con motivo (solo Super administrador; script 62)",
)
async def corregir(
    request: Request,
    requerimiento_id: UUID,
    cuerpo: CorreccionEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)],
) -> Response:
    correccion = Correccion(
        radicado=cuerpo.radicado,
        ente_id=cuerpo.ente_id,
        dependencia_id=cuerpo.dependencia_id,
        asunto=cuerpo.asunto,
        fecha_radicacion=_dia(cuerpo.fecha_radicacion),
        fecha_limite=_dia(cuerpo.fecha_limite),
        motivo=cuerpo.motivo,
    )
    await casos.corregir(_repositorio(request, contexto), str(requerimiento_id), correccion)
    return Response(status_code=204)


@router.post(
    "/{requerimiento_id}/reapertura",
    status_code=204,
    response_class=Response,
    summary="Reabre un requerimiento cerrado por error, con motivo (solo Super administrador; script 63)",
)
async def reabrir(
    request: Request,
    requerimiento_id: UUID,
    cuerpo: ReaperturaEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)],
) -> Response:
    await casos.reabrir(_repositorio(request, contexto), str(requerimiento_id), cuerpo.motivo)
    return Response(status_code=204)


@router.post(
    "/cierre-orfeo/revision",
    response_model=RevisionCierreOrfeoRespuesta,
    summary="Revisa una lista para «Cerrar con ORFEO», sin cambiar nada (Super administrador y Control Interno; 71)",
)
async def revisar_cierre_orfeo(
    request: Request,
    cuerpo: RevisionCierreOrfeoEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.CONTROL_INTERNO)],
) -> RevisionCierreOrfeoRespuesta:
    lineas = [linea.model_dump() for linea in cuerpo.lineas]
    return RevisionCierreOrfeoRespuesta.model_validate(
        await casos.revisar_cierre_orfeo(_repositorio(request, contexto), lineas)
    )


@router.post(
    "/cierre-orfeo",
    response_model=CierreOrfeoRespuesta,
    summary="Cierra con el radicado ORFEO de respuesta, sin PDF, con motivo (Super administrador y Control Interno)",
)
async def cerrar_con_orfeo(
    request: Request,
    cuerpo: CierreOrfeoEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.CONTROL_INTERNO)],
) -> CierreOrfeoRespuesta:
    lineas = [linea.model_dump() for linea in cuerpo.lineas]
    return CierreOrfeoRespuesta.model_validate(
        await casos.cerrar_con_orfeo(_repositorio(request, contexto), lineas, cuerpo.motivo)
    )


@router.post(
    "/orfeo/solicitudes",
    response_model=SolicitudOrfeoPedida,
    summary="«Conectar con ORFEO»: deja una solicitud de revisión en cola (Super administrador y Control Interno)",
)
async def solicitar_revision_orfeo(
    request: Request,
    cuerpo: SolicitudOrfeoEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.CONTROL_INTERNO)],
) -> SolicitudOrfeoPedida:
    del cuerpo  # vacío a propósito
    return SolicitudOrfeoPedida.model_validate(await casos.solicitar_revision_orfeo(_repositorio(request, contexto)))


@router.get(
    "/orfeo/solicitudes/ultima",
    response_model=UltimaSolicitudOrfeo,
    summary="Estado de la última solicitud de revisión de ORFEO (Super administrador y Control Interno; script 71)",
)
async def ultima_solicitud_orfeo(
    request: Request,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.CONTROL_INTERNO)],
) -> UltimaSolicitudOrfeo:
    fila = await casos.ultima_solicitud_orfeo(_repositorio(request, contexto))
    return UltimaSolicitudOrfeo(solicitud=None if fila is None else SolicitudOrfeoRespuesta.model_validate(fila))


@router.post("/soportes/enlace", response_model=EnlaceSoporte, summary="Enlace temporal (5 minutos) del PDF de soporte")
async def enlace_soporte(
    request: Request, pedido: SoportePedido, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> EnlaceSoporte:
    if not ruta_valida(pedido.path):
        raise ErrorApi(422, MENSAJE_RUTA_INVALIDA, Codigo.DATOS_INVALIDOS)
    return EnlaceSoporte(
        url=await casos.enlace_soporte(_descargas(request, contexto), _soportes(request, contexto), pedido.path)
    )
