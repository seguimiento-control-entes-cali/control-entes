"""Rutas de AVANCES y DOCUMENTOS de ``planes`` (B-36, parte 3 de 4; ``docs/backend/B36_PLANES.md`` §4). Prefijo
``/api/v1/planes``, como ``rutas.py`` (las rutas de un solo segmento después del prefijo, p. ej. ``/archivos``, NO se
usan: ``GET /{plan_id}`` de la parte 1 las atraparía; por eso el inventario es ``/archivos/inventario``).

Ruta → contrato de la 3.0 (``frontend/src/datos/contratos/index.ts:320-353``) → roles de la ruta (= quien la base deja):

* ``POST /acciones/{id}/avances`` (datos y PDF, este opcional) →
  ``reportar`` → secretario y enlace (``pm_reportar_avance``, 47:175-177: el Super administrador ya no reporta,
  decisión de Erika del 5-dic-2026; Control Interno revisa);
* ``POST /avances/{id}/revision`` ``{estado, observacion}`` → ``revisar`` → admin y control interno
  (``pm_revisar_avance``, 40:291-293; nadie valida lo que él mismo reportó, 40:298-300);
* ``POST /documentos`` (datos y archivo)
  → ``subirDocumento`` → admin, control interno, secretario y enlace (``archivo_doc_subir``, 20:196-197;
  ``archivo_doc_subir_dep``, 29:119-122);
* ``GET /documentos/{id}/contenido`` → ``contenidoDocumento`` → cualquier rol (``archivo_doc_leer*`` y
  ``archivo_leer*`` recortan);
* ``PATCH /documentos/{id}`` ``{papelera}`` → ``moverDocumento`` → admin y control interno (``archivo_doc_papelera``,
  20:199-201);
* ``DELETE /documentos/{id}`` → ``purgarDocumento`` → solo admin (``archivo_doc_purgar``, 20:204-205, y
  ``archivo_borrar``, 20:169-170);
* ``POST /{plan_id}/plan-firmado`` (ordenador del gasto y PDF firmado) → ``cargarPlanFirmado`` → admin,
  secretario y enlace (``pm_cargar_plan_firmado``, script 51: la dependencia del plan o el Super administrador como
  respaldo; Control Interno no lo carga, lo revisa y registra la suscripción);
* ``GET /archivos/inventario`` → ``inventarioArchivos`` → cualquier rol (la RLS de cada tabla recorta);
* ``POST /archivos/contenido`` ``{deposito, path, uso}`` (solo lee) → ``descargarArchivo`` → cualquier rol (las políticas del depósito).

NADA DE TEXTO EN LA DIRECCIÓN (AD-34): los datos viajan con el archivo en el cuerpo (``core/datos_y_archivo.py``) y la
ruta de un archivo, que lleva el nombre que le puso la persona, va en el JSON de un ``POST`` que solo lee.
"""

from __future__ import annotations

import time
from typing import Annotated, Any, Final
from uuid import UUID

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from control_entes.core.almacen import almacen_de_la_app, ruta_valida, usuario_almacen
from control_entes.core.datos_y_archivo import documentar_subida, leer_datos_y_archivo
from control_entes.core.descargas import RegistroDescargasBd
from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.planes.aplicacion import avances_documentos as casos
from control_entes.modules.planes.aplicacion import plan_firmado as casos_firmado
from control_entes.modules.planes.dominio.avances_documentos import (
    MENSAJE_DOCUMENTO_GRANDE,
    MENSAJE_PDF_GRANDE,
    MENSAJE_RUTA_INVALIDA,
    MIME_DOCUMENTO,
    TAMANO_MAXIMO_DOCUMENTO,
    TAMANO_MAXIMO_SOPORTE,
    AvanceRecibido,
    Deposito,
    EstadoRevision,
    PdfRecibido,
    TipoDocumento,
    UsoArchivo,
    cantidad_de_texto,
    sin_espacios,
    txt,
)
from control_entes.modules.planes.dominio.escrituras import MENSAJE_SIN_PERMISO
from control_entes.modules.planes.infraestructura.archivos_almacen import ArchivosDePlanes
from control_entes.modules.planes.infraestructura.avances_documentos_bd import RepositorioAvancesDocumentosBd

router = APIRouter(prefix="/api/v1/planes", tags=["planes"])

LARGO_TEXTO: Final = 2000
_TIPO_BINARIO: Final = "application/octet-stream"


class AvanceReportado(BaseModel):
    """``{ hash }`` del contrato (``contratos:330``) más el id del avance nuevo."""

    id: str
    hash: str | None


class AvanceEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fecha_corte: Annotated[str, Field(max_length=40)] = ""
    cantidad: Annotated[str, Field(max_length=40)] = ""
    descripcion: Annotated[str, Field(max_length=LARGO_TEXTO)] = ""
    radicado_orfeo: Annotated[str, Field(max_length=60)] = ""
    tipo_archivo: Annotated[str, Field(max_length=255)] = ""


class PlanFirmadoEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ordenador_gasto: Annotated[str, Field(max_length=casos_firmado.LARGO_MAXIMO_ORDENADOR)] = ""
    tipo_archivo: Annotated[str, Field(max_length=255)] = ""


class DocumentoEntrada(BaseModel):
    """El tipo del archivo sale de la extensión del nombre y del contenido (``MIME_DOCUMENTO``), no se pide."""

    model_config = ConfigDict(extra="forbid")

    nombre: Annotated[str, Field(max_length=255)] = ""
    tipo: TipoDocumento = "otro"
    plan_id: UUID | None = None
    requerimiento_id: UUID | None = None
    radicado_orfeo: Annotated[str, Field(max_length=60)] = ""
    observaciones: Annotated[str, Field(max_length=LARGO_TEXTO)] = ""


class ArchivoPedido(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    deposito: Deposito
    path: Annotated[str, Field(max_length=1024)] = ""
    uso: UsoArchivo = "descarga"


class RevisionAvanceEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    estado: EstadoRevision
    observacion: Annotated[str, Field(max_length=LARGO_TEXTO)] = ""


class DocumentoCreado(BaseModel):
    id: str


class PapeleraEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    papelera: bool


class ArchivoInventarioRespuesta(BaseModel):
    """``ArchivoInventario`` de la 3.0 (``frontend/src/dominio/respaldo-archivos.ts:6-12``)."""

    deposito: Deposito
    path: str
    nombre: str
    sha256: str
    origen: str


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioAvancesDocumentosBd:
    return RepositorioAvancesDocumentosBd(transacciones_de(request, sesion_de(contexto)))


def _archivos(request: Request, contexto: ContextoAcceso) -> ArchivosDePlanes:
    return ArchivosDePlanes(almacen_de_la_app(request), usuario_almacen(contexto))


def _descargas(request: Request, contexto: ContextoAcceso) -> RegistroDescargasBd:
    return RegistroDescargasBd(transacciones_de(request, sesion_de(contexto)))


def _reloj_ms() -> int:
    return time.time_ns() // 1_000_000


def _adjunto(contenido: bytes, mime: str) -> Response:
    """El archivo como descarga (nunca para mostrarlo en la página del backend)."""
    tipo = mime if mime in MIME_DOCUMENTO.values() else _TIPO_BINARIO
    return Response(
        content=contenido,
        media_type=tipo,
        headers={"Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff"},
    )


_DESCARGA: Final[dict[int | str, dict[str, Any]]] = {
    200: {"content": {_TIPO_BINARIO: {"schema": {"type": "string", "format": "binary"}}}}
}


@router.post(
    "/acciones/{accion_id}/avances",
    status_code=201,
    response_model=AvanceReportado,
    openapi_extra=documentar_subida(AvanceEntrada, TAMANO_MAXIMO_SOPORTE, MENSAJE_PDF_GRANDE),
    summary="Reporta un avance con su soporte: PDF o radicado ORFEO (secretario, enlace)",
)
async def reportar_avance(
    request: Request,
    accion_id: UUID,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.SECRETARIO, Rol.ENLACE)],
) -> AvanceReportado:
    d, contenido = await leer_datos_y_archivo(request, AvanceEntrada, TAMANO_MAXIMO_SOPORTE, MENSAJE_PDF_GRANDE)
    pdf = PdfRecibido(contenido, d.tipo_archivo) if contenido else None
    # Lo que hace la pantalla antes de llamar (Formularios.tsx:698-703): txt en todo y el ORFEO sin espacios.
    avance = AvanceRecibido(
        fecha_corte=txt(d.fecha_corte),
        cantidad=cantidad_de_texto(txt(d.cantidad)),
        descripcion=txt(d.descripcion),
        radicado_orfeo=sin_espacios(txt(d.radicado_orfeo)),
    )
    nuevo, huella = await casos.reportar(
        _repositorio(request, contexto), _archivos(request, contexto), str(accion_id), avance, pdf, _reloj_ms
    )
    return AvanceReportado(id=nuevo, hash=huella)


@router.post(
    "/{plan_id}/plan-firmado",
    status_code=201,
    response_model=DocumentoCreado,
    openapi_extra=documentar_subida(PlanFirmadoEntrada, TAMANO_MAXIMO_SOPORTE, MENSAJE_PDF_GRANDE),
    summary="Carga el plan firmado (PDF del PM_01 con las dos firmas) y el ordenador del gasto (script 51)",
)
async def cargar_plan_firmado(
    request: Request,
    plan_id: UUID,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.SECRETARIO, Rol.ENLACE)],
) -> DocumentoCreado:
    d, contenido = await leer_datos_y_archivo(request, PlanFirmadoEntrada, TAMANO_MAXIMO_SOPORTE, MENSAJE_PDF_GRANDE)
    pdf = PdfRecibido(contenido, d.tipo_archivo) if contenido else None
    nuevo = await casos_firmado.cargar_plan_firmado(
        _repositorio(request, contexto), _archivos(request, contexto), str(plan_id), pdf, d.ordenador_gasto, _reloj_ms
    )
    return DocumentoCreado(id=nuevo)


@router.post(
    "/avances/{avance_id}/revision",
    status_code=204,
    response_class=Response,
    summary="Valida o devuelve un avance reportado (admin, control interno)",
)
async def revisar_avance(
    request: Request,
    avance_id: UUID,
    cuerpo: RevisionAvanceEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.CONTROL_INTERNO)],
) -> Response:
    await casos.revisar(_repositorio(request, contexto), str(avance_id), cuerpo.estado, cuerpo.observacion)
    return Response(status_code=204)


@router.post(
    "/documentos",
    status_code=201,
    response_model=DocumentoCreado,
    openapi_extra=documentar_subida(DocumentoEntrada, TAMANO_MAXIMO_DOCUMENTO, MENSAJE_DOCUMENTO_GRANDE),
    summary="Guarda un archivo en el archivo documental con su huella (admin, control interno, secretario, enlace)",
)
async def subir_documento(
    request: Request,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.CONTROL_INTERNO, Rol.SECRETARIO, Rol.ENLACE)],
) -> DocumentoCreado:
    d, contenido = await leer_datos_y_archivo(
        request, DocumentoEntrada, TAMANO_MAXIMO_DOCUMENTO, MENSAJE_DOCUMENTO_GRANDE
    )
    nuevo = await casos.subir_documento(
        _repositorio(request, contexto),
        _archivos(request, contexto),
        contenido,
        d.nombre,
        d.tipo,
        None if d.plan_id is None else str(d.plan_id),
        None if d.requerimiento_id is None else str(d.requerimiento_id),
        d.radicado_orfeo,
        d.observaciones,
        _reloj_ms,
        ruta_valida,
    )
    return DocumentoCreado(id=nuevo)


@router.get(
    "/documentos/{documento_id}/contenido",
    response_class=Response,
    responses=_DESCARGA,
    summary="Contenido de un documento del archivo documental",
)
async def contenido_documento(
    request: Request, documento_id: UUID, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> Response:
    documento, contenido = await casos.contenido_documento(
        _repositorio(request, contexto), _descargas(request, contexto), _archivos(request, contexto), str(documento_id)
    )
    return _adjunto(contenido, documento.mime)


@router.patch(
    "/documentos/{documento_id}",
    status_code=204,
    response_class=Response,
    summary="Envía un documento a la papelera o lo restaura (admin, control interno)",
)
async def mover_documento(
    request: Request,
    documento_id: UUID,
    cuerpo: PapeleraEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.CONTROL_INTERNO)],
) -> Response:
    await casos.mover_documento(_repositorio(request, contexto), str(documento_id), cuerpo.papelera)
    return Response(status_code=204)


@router.delete(
    "/documentos/{documento_id}",
    status_code=204,
    response_class=Response,
    summary="Borra definitivamente un documento que está en la papelera (solo admin)",
)
async def purgar_documento(
    request: Request, documento_id: UUID, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> Response:
    await casos.purgar_documento(_repositorio(request, contexto), _archivos(request, contexto), str(documento_id))
    return Response(status_code=204)


@router.get(
    "/archivos/inventario",
    response_model=list[ArchivoInventarioRespuesta],
    summary="Archivos con su huella registrada: soportes de respuestas y de avances y archivo documental",
)
async def inventario_archivos(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> list[ArchivoInventarioRespuesta]:
    return [
        ArchivoInventarioRespuesta(deposito=i.deposito, path=i.path, nombre=i.nombre, sha256=i.sha256, origen=i.origen)
        for i in await casos.inventario(_repositorio(request, contexto))
    ]


@router.post(
    "/archivos/contenido",
    response_class=Response,
    responses=_DESCARGA,
    summary="Contenido de un archivo del inventario",
)
async def descargar_archivo(
    request: Request, pedido: ArchivoPedido, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> Response:
    if not ruta_valida(pedido.path):
        raise ErrorApi(422, MENSAJE_RUTA_INVALIDA, Codigo.DATOS_INVALIDOS)
    if pedido.uso == "verificacion" and contexto.rol is not Rol.ADMIN:
        # Entrega el archivo sin registrar la descarga: solo para quien tiene la pantalla que verifica las huellas
        raise ErrorApi(403, MENSAJE_SIN_PERMISO, Codigo.SIN_PERMISO)
    contenido = await casos.descargar_archivo(
        _descargas(request, contexto), _archivos(request, contexto), pedido.deposito, pedido.path, pedido.uso
    )
    return _adjunto(contenido, "application/pdf" if pedido.deposito == "soportes" else _TIPO_BINARIO)
