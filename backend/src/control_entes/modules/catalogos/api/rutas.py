"""Rutas de ``catalogos`` (B-30; DISENO_BACKEND §11, «catalogos»).

Ruta → contrato de la 3.0 (``frontend/src/datos/contratos/index.ts``) → roles (fuente):

* ``GET /entes``, ``GET /dependencias``, ``GET /configuracion`` → ``entes()``, ``dependencias()``,
  ``configuracion()`` (:130-132) → cualquier rol (``entes_read``, ``deps_read``, ``config_read``: ``01:338-343``);
* ``POST /entes`` y ``PUT /entes/{id}`` → ``guardarEnte`` (:134) sin y con id → admin (``entes_ins``, ``entes_upd``:
  ``01_schema.sql:341-342``);
* ``POST /dependencias`` y ``PUT /dependencias/{id}`` → ``guardarDependencia`` (:136) → admin (``deps_ins``,
  ``deps_upd``: ``01:344-345``);
* ``GET /dependencias/{id}/plantilla`` → ``plantillaOficio`` (:138) → cualquier rol (``plantillas_leer``,
  ``30_proyectar_respuesta.sql:25-26``);
* ``PUT /dependencias/{id}/plantilla`` → ``subirPlantillaOficio`` (:140-143) → admin (``plantillas_subir`` y
  ``plantillas_reemplazar``, ``30:28-33``);
* ``GET /plantillas`` → ``dependenciasConPlantilla`` (:145) → cualquier rol (``30:25-26``).

Diferencias a propósito con DISENO §11 (que decía ``PUT /entes[/{id}]``): crear es ``POST`` (201 con el id nuevo) y
actualizar es ``PUT`` con el id en la ruta (204); actualizar un id que no existe responde 404 (la 3.0 hoy no se
entera). La plantilla viaja como el archivo mismo (cuerpo binario ``.docx``), no como JSON; sin plantilla, 204.

B-38 (decisión C0 de Erika, 5-dic-2026): ``GET /dependencias`` entrega el ``telefono`` completo a admin, alcalde y
control interno, y a secretario y enlace solo los últimos 4 dígitos (``shared/enmascarado.celular_para_rol``). Las
dependencias solo las escribe el admin, que recibe el número completo.
"""

from __future__ import annotations

from typing import Annotated, Final

from fastapi import APIRouter, Path, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from control_entes.core.almacen import almacen_de_la_app, usuario_almacen
from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.sesion import Rol
from control_entes.core.tope_cuerpo import entero_de_content_length, tope_de_cuerpo
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.catalogos.aplicacion import casos
from control_entes.modules.catalogos.dominio.modelos import (
    MENSAJE_NO_ES_DOCX,
    MENSAJE_PLANTILLA_GRANDE,
    TAMANO_MAXIMO_PLANTILLA,
    TIPO_DOCX,
    DatosDependencia,
    DatosEnte,
)
from control_entes.modules.catalogos.infraestructura.plantillas_almacen import PlantillasEnAlmacen
from control_entes.modules.catalogos.infraestructura.repositorio_bd import RepositorioCatalogosBd
from control_entes.shared.enmascarado import celular_texto_para_rol

router = APIRouter(prefix="/api/v1/catalogos", tags=["catalogos"])

# Tope de texto por campo: defensa contra cuerpos enormes (la base no limita el largo de estas columnas).
LARGO_MAXIMO: Final = 500
IdBd = Annotated[int, Path(ge=1, le=9_223_372_036_854_775_807, description="id (bigint) de la tabla")]
Texto = Annotated[str, Field(max_length=LARGO_MAXIMO)]


class EnteRespuesta(BaseModel):
    """``Ente`` de la 3.0 (``contratos/index.ts:104-112``)."""

    id: int
    nombre: str
    sigla: str
    tipo: str
    activo: bool
    titularNombre: str
    titularCargo: str


class EnteEntrada(BaseModel):
    """``Omit<Ente, 'id'>``: el id va en la ruta. Campos desconocidos → 422."""

    model_config = ConfigDict(extra="forbid")

    nombre: Texto
    sigla: Texto
    tipo: Texto
    activo: bool
    titularNombre: Texto = ""
    titularCargo: Texto = ""

    def datos(self) -> DatosEnte:
        return DatosEnte(
            nombre=self.nombre,
            sigla=self.sigla,
            tipo=self.tipo,
            activo=self.activo,
            titular_nombre=self.titularNombre,
            titular_cargo=self.titularCargo,
        )


class DependenciaRespuesta(BaseModel):
    """``Dependencia`` de la 3.0 (``contratos/index.ts:113-123``)."""

    id: int
    nombre: str
    secretarioNombre: str
    correo: str
    telefono: str
    activo: bool
    cargoRemitente: str


class DependenciaEntrada(BaseModel):
    """``Omit<Dependencia, 'id'>``: el id va en la ruta. Campos desconocidos → 422."""

    model_config = ConfigDict(extra="forbid")

    nombre: Texto
    secretarioNombre: Texto
    correo: Texto
    telefono: Texto
    activo: bool
    cargoRemitente: Texto = ""

    def datos(self) -> DatosDependencia:
        return DatosDependencia(
            nombre=self.nombre,
            secretario_nombre=self.secretarioNombre,
            correo=self.correo,
            telefono=self.telefono,
            activo=self.activo,
            cargo_remitente=self.cargoRemitente,
        )


class ConfiguracionRespuesta(BaseModel):
    """``Configuracion`` de la 3.0 (``contratos/index.ts:124-127``)."""

    diasRojo: int
    correoDisciplinario: str


class Creado(BaseModel):
    """Id del registro creado (la 3.0 no lo usa hoy; sirve para la paridad y las pruebas)."""

    id: int


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioCatalogosBd:
    return RepositorioCatalogosBd(transacciones_de(request, sesion_de(contexto)))


def _plantillas(request: Request, contexto: ContextoAcceso) -> PlantillasEnAlmacen:
    return PlantillasEnAlmacen(almacen_de_la_app(request), usuario_almacen(contexto))


# --- Lecturas ------------------------------------------------------------------------------------------------


@router.get("/entes", response_model=list[EnteRespuesta], summary="Entes de control, ordenados por nombre")
async def entes(request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]) -> list[EnteRespuesta]:
    return [
        EnteRespuesta(
            id=e.id,
            nombre=e.nombre,
            sigla=e.sigla,
            tipo=e.tipo,
            activo=e.activo,
            titularNombre=e.titular_nombre,
            titularCargo=e.titular_cargo,
        )
        for e in await casos.entes(_repositorio(request, contexto))
    ]


@router.get("/dependencias", response_model=list[DependenciaRespuesta], summary="Dependencias, ordenadas por nombre")
async def dependencias(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> list[DependenciaRespuesta]:
    return [
        DependenciaRespuesta(
            id=d.id,
            nombre=d.nombre,
            secretarioNombre=d.secretario_nombre,
            correo=d.correo,
            telefono=celular_texto_para_rol(d.telefono, contexto.rol),  # B-38, decisión C0
            activo=d.activo,
            cargoRemitente=d.cargo_remitente,
        )
        for d in await casos.dependencias(_repositorio(request, contexto))
    ]


@router.get(
    "/configuracion",
    response_model=ConfiguracionRespuesta,
    summary="Días para el semáforo rojo y correo de Control Disciplinario",
)
async def configuracion(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> ConfiguracionRespuesta:
    c = await casos.configuracion(_repositorio(request, contexto))
    return ConfiguracionRespuesta(diasRojo=c.dias_rojo, correoDisciplinario=c.correo_disciplinario)


# --- Escrituras (solo Super administrador) -------------------------------------------------------------------


@router.post("/entes", status_code=201, response_model=Creado, summary="Crea un ente de control (solo admin)")
async def crear_ente(
    request: Request, cuerpo: EnteEntrada, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> Creado:
    return Creado(id=await casos.crear_ente(_repositorio(request, contexto), cuerpo.datos()))


@router.put(
    "/entes/{ente_id}",
    status_code=204,
    response_class=Response,
    summary="Actualiza un ente de control (solo admin; 404 si no existe)",
)
async def actualizar_ente(
    request: Request, ente_id: IdBd, cuerpo: EnteEntrada, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> Response:
    await casos.actualizar_ente(_repositorio(request, contexto), ente_id, cuerpo.datos())
    return Response(status_code=204)


@router.post("/dependencias", status_code=201, response_model=Creado, summary="Crea una dependencia (solo admin)")
async def crear_dependencia(
    request: Request, cuerpo: DependenciaEntrada, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> Creado:
    return Creado(id=await casos.crear_dependencia(_repositorio(request, contexto), cuerpo.datos()))


@router.put(
    "/dependencias/{dependencia_id}",
    status_code=204,
    response_class=Response,
    summary="Actualiza una dependencia (solo admin; 404 si no existe)",
)
async def actualizar_dependencia(
    request: Request,
    dependencia_id: IdBd,
    cuerpo: DependenciaEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)],
) -> Response:
    await casos.actualizar_dependencia(_repositorio(request, contexto), dependencia_id, cuerpo.datos())
    return Response(status_code=204)


# --- Plantillas de oficio (depósito «plantillas», script 30) -------------------------------------------------

_DOCX_BINARIO: Final = {TIPO_DOCX: {"schema": {"type": "string", "format": "binary"}}}


@router.get(
    "/dependencias/{dependencia_id}/plantilla",
    response_class=Response,
    responses={
        200: {"content": _DOCX_BINARIO, "description": "La plantilla (.docx)"},
        204: {"description": "Sin plantilla"},
    },
    summary="Plantilla Word del oficio de respuesta de la dependencia (204 si no tiene)",
)
async def plantilla(
    request: Request, dependencia_id: IdBd, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> Response:
    contenido = await casos.plantilla(_plantillas(request, contexto), dependencia_id)
    if contenido is None:
        return Response(status_code=204)
    return Response(content=contenido, media_type=TIPO_DOCX)


async def _cuerpo_con_limite(request: Request, limite: int) -> bytes:
    """Lee el cuerpo sin pasar de ``limite`` bytes (un cuerpo enorme se corta y responde 413 sin guardarse entero)."""
    # H-2 del PR #138: solo dígitos ASCII (``"²".isdigit()`` es True y ``int("²")`` falla)
    declarado = entero_de_content_length(request.headers.get("content-length", ""))
    if declarado is not None and declarado > limite:
        raise ErrorApi(413, MENSAJE_PLANTILLA_GRANDE, Codigo.DATOS_INVALIDOS)
    leido = bytearray()
    async for trozo in request.stream():
        leido.extend(trozo)
        if len(leido) > limite:
            raise ErrorApi(413, MENSAJE_PLANTILLA_GRANDE, Codigo.DATOS_INVALIDOS)
    return bytes(leido)


@router.put(
    "/dependencias/{dependencia_id}/plantilla",
    status_code=204,
    response_class=Response,
    openapi_extra={
        "requestBody": {"required": True, "content": _DOCX_BINARIO},
        **tope_de_cuerpo(TAMANO_MAXIMO_PLANTILLA, MENSAJE_PLANTILLA_GRANDE),
    },
    summary="Sube o reemplaza la plantilla Word de la dependencia (solo admin; .docx de hasta 5 MB)",
)
async def subir_plantilla(
    request: Request, dependencia_id: IdBd, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> Response:
    tipo = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if tipo != TIPO_DOCX:
        raise ErrorApi(422, MENSAJE_NO_ES_DOCX, Codigo.DATOS_INVALIDOS)
    contenido = await _cuerpo_con_limite(request, TAMANO_MAXIMO_PLANTILLA)
    await casos.subir_plantilla(_plantillas(request, contexto), dependencia_id, contenido)
    return Response(status_code=204)


@router.get("/plantillas", response_model=list[int], summary="Ids de las dependencias que ya tienen plantilla")
async def dependencias_con_plantilla(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> list[int]:
    return await casos.dependencias_con_plantilla(_plantillas(request, contexto))
