"""Rutas de ``sistema`` (B-37; DISENO_BACKEND §11, «sistema», y §19).

Ruta → contrato de la 3.0 (``frontend/src/datos/contratos/index.ts:280-305``) → acceso de la ruta (fuente):

* ``GET /configuracion`` → ``general`` (:283) → cualquier rol (``config_read``, ``01_schema.sql:338``);
* ``PATCH /configuracion`` → ``guardar`` (:287) → admin (``config_write``, ``01:339``);
* ``POST /errores`` → ``registrarError`` (:285) → toda sesión, también sin rol (``registrar_error_app`` solo exige
  ``auth.uid()``, ``17:52-53``; tope de 20 por hora en la base, ``17:55-57``);
* ``POST /resumen/prueba`` → ``probarResumen`` (:289) → admin (``resumen-semanal/index.ts:131-135``);
* ``GET /avisos/vista-previa`` → ``vistaPreviaAvisos`` (:291) → admin (``avisos-planes/index.ts:63-67``);
* ``GET /avisos-requerimientos/vista-previa`` → ``vistaPreviaAvisosRequerimientos`` → admin
  (``avisos-requerimientos/index.ts``, script 66);
* ``GET /respaldos`` → ``respaldos`` (:293) → admin (``respaldos_leer``, ``17:22-23``);
* ``POST /respaldos`` → ``crearRespaldo`` (:295) → admin (``respaldo/index.ts:78-82``);
* ``GET /respaldos/{nombre}/enlace`` → ``urlRespaldo`` (:297) → admin (``17:22-23``);
* ``GET /eventos`` y ``PATCH /eventos/{id}`` → ``eventos`` y ``marcarRevisado`` (:299-300) → admin
  (``eventos_leer`` y ``eventos_revisar``, ``17:40-44``);
* ``GET /cargas`` → ``ultimasCargas`` (:302) → admin, alcalde y control interno (``hcargas_read``, ``16:26-27``).

Las tres que usan una Edge Function la REENVÍAN con el token del usuario (``core/funciones.py``); la función vuelve a
decidir. «Crear copia ahora» y «Enviar prueba» tienen además un límite de frecuencia por usuario (una copia lee todas
las tablas; la prueba envía un correo).
"""

from __future__ import annotations

import json
import logging
from typing import Annotated, Any, Final

from fastapi import APIRouter, Path, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

from control_entes.core.almacen import almacen_de_la_app, usuario_almacen
from control_entes.core.descargas import RegistroDescargasBd
from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.funciones import funciones_de_la_app, usuario_funciones
from control_entes.core.limite_frecuencia import Limitado, LimitadorFrecuencia, RegistroDeLimitadores
from control_entes.core.permisos import (
    ContextoAcceso,
    acceso_cualquier_rol,
    acceso_roles,
    acceso_sesion,
    sesion_de,
)
from control_entes.core.registro import registrar
from control_entes.core.sesion import Rol
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.sistema.aplicacion import casos
from control_entes.modules.sistema.dominio.modelos import CambiosConfiguracion
from control_entes.modules.sistema.infraestructura.repositorio_bd import RepositorioSistemaBd
from control_entes.modules.sistema.infraestructura.servidor import FuncionesSistemaServidor, RespaldosEnAlmacen

router = APIRouter(prefix="/api/v1/sistema", tags=["sistema"])

# Topes de defensa. El mensaje lo corta la base a 500 (17:59); el detalle no tiene tope en la base.
LARGO_MENSAJE_ERROR: Final = 2000
TAMANO_DETALLE_ERROR: Final = 8 * 1024
LARGO_CORREO: Final = 254
LARGO_FIRMANTE: Final = 200  # config_firmante_planes_largo (supabase/43_registrar_suscripcion.sql)
# Límites de frecuencia por usuario, en esta copia del backend (P-10, como core/limite_frecuencia.py).
INTERVALO_RESPALDO_S: Final = 60.0
INTERVALO_RESUMEN_S: Final = 30.0
SIN_CACHE: Final = {"Cache-Control": "no-store"}


class ConfiguracionGeneralRespuesta(BaseModel):
    """``ConfiguracionGeneral`` (``frontend/src/dominio/configuracion.ts:6-18``). Las columnas de un script sin
    instalar NO aparecen (la 3.0 lo pregunta con ``'resumen_activo' in c``, :20-22)."""

    dias_rojo: int
    correo_disciplinario: str
    resumen_activo: bool | None = None
    resumen_ultimo: str | None = None
    resumen_ultimo_detalle: str | None = None
    respaldo_ultimo: str | None = None
    respaldo_ultimo_detalle: str | None = None
    avisos_activo: bool | None = None
    avisos_copia_correo: str | None = None
    avisos_ultimo: str | None = None
    avisos_ultimo_detalle: str | None = None
    avisos_req_activo: bool | None = None
    avisos_req_copia_ci: str | None = None
    avisos_req_ultimo: str | None = None
    avisos_req_ultimo_detalle: str | None = None
    avisos_req_a_dependencias: bool | None = None
    avisos_req_ultimo_resumen: str | None = None
    firmante_planes_nombre: str | None = None
    firmante_planes_cargo: str | None = None


class CambiosConfiguracionEntrada(BaseModel):
    """``Partial<ConfiguracionGeneral>`` con los campos que edita la 3.0; campos desconocidos → 422."""

    model_config = ConfigDict(extra="forbid")

    dias_rojo: Annotated[int, Field(ge=-1_000_000, le=1_000_000)] | None = None
    correo_disciplinario: Annotated[str, Field(max_length=LARGO_CORREO)] | None = None
    resumen_activo: bool | None = None
    avisos_activo: bool | None = None
    avisos_copia_correo: Annotated[str, Field(max_length=LARGO_CORREO)] | None = None
    # Script 66: aviso de vencimiento de requerimientos y correo del enlace de Control Interno
    avisos_req_activo: bool | None = None
    avisos_req_copia_ci: Annotated[str, Field(max_length=LARGO_CORREO)] | None = None
    # Script 68: «Enviar también a las dependencias» (falso = solo al enlace de Control Interno)
    avisos_req_a_dependencias: bool | None = None
    # Script 43: firmante por defecto de los planes (mismos topes que la base: 200 caracteres)
    firmante_planes_nombre: Annotated[str, Field(max_length=LARGO_FIRMANTE)] | None = None
    firmante_planes_cargo: Annotated[str, Field(max_length=LARGO_FIRMANTE)] | None = None


class ErrorAppEntrada(BaseModel):
    """``registrarError(mensaje, detalle)`` (contratos :285)."""

    model_config = ConfigDict(extra="forbid")

    mensaje: Annotated[str, Field(max_length=LARGO_MENSAJE_ERROR)]
    detalle: dict[str, Any] = Field(default_factory=dict)

    @field_validator("detalle")
    @classmethod
    def _detalle_corto(cls, valor: dict[str, Any]) -> dict[str, Any]:
        if len(json.dumps(valor, ensure_ascii=False).encode("utf-8")) > TAMANO_DETALLE_ERROR:
            raise ValueError("el detalle supera 8 KB")
        return valor


class ResumenRespuesta(BaseModel):
    enviados: int


class DependenciaAvisoRespuesta(BaseModel):
    dependencia: str
    previo: int
    atraso: int
    correo: str


class VistaPreviaRespuesta(BaseModel):
    """``VistaPreviaAvisos`` (``configuracion.ts:80-87``)."""

    hoy: str
    dia_habil: bool
    activo: bool
    copia: str
    sin_dependencia: int
    dependencias: list[DependenciaAvisoRespuesta]


class DependenciaAvisoRequerimientosRespuesta(BaseModel):
    dependencia: str
    previo: int
    vencido: int
    correo: str


class VistaPreviaRequerimientosRespuesta(BaseModel):
    """``VistaPreviaAvisosRequerimientos`` (``configuracion.ts``; script 66)."""

    hoy: str
    dia_habil: bool
    activo: bool
    copia_ci: str
    copia_ci_requerimientos: int
    administradores: list[str]
    sin_dependencia: int
    dependencias: list[DependenciaAvisoRequerimientosRespuesta]
    # Script 68: solo llegan si la función los da (una función anterior al 68 no los trae)
    a_dependencias: bool | None = None
    columna_68: bool | None = None
    # Scripts 69 y 72 (resumen cada 5 días a Control Interno): solo llegan si la función los da
    copia_ci_vencidos: int | None = None
    copia_ci_respondidos: int | None = None
    dia_resumen: bool | None = None
    proximo_resumen: str | None = None
    ultimo_resumen: str | None = None
    columna_72: bool | None = None


class ArchivoRespaldoRespuesta(BaseModel):
    nombre: str
    kb: int | None


class RespaldoCreadoRespuesta(BaseModel):
    registros: int
    kb: int


class EnlaceRespaldo(BaseModel):
    url: str


class EventoSistemaRespuesta(BaseModel):
    """``EventoSistema`` (``configuracion.ts:60-68``)."""

    id: int
    created_at: str
    origen: str
    nivel: str
    mensaje: str
    detalle: Any
    usuario: str | None


class RevisadoEntrada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revisado: bool

    @field_validator("revisado")
    @classmethod
    def _solo_verdadero(cls, valor: bool) -> bool:
        # La app solo marca como revisado (index.ts:941); desmarcar no está en el contrato.
        if valor is not True:
            raise ValueError("solo se puede marcar como revisado")
        return valor


class CargaRespuesta(BaseModel):
    """``CargaExcel`` (``configuracion.ts:74-79``)."""

    created_at: str
    vigencias: list[int] | None
    registros: int
    usuario: str


NombreRespaldo = Annotated[str, Path(max_length=200)]
IdEvento = Annotated[int, Path(ge=1, le=9_223_372_036_854_775_807)]


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioSistemaBd:
    return RepositorioSistemaBd(transacciones_de(request, sesion_de(contexto)))


def _funciones(request: Request, contexto: ContextoAcceso) -> FuncionesSistemaServidor:
    return FuncionesSistemaServidor(funciones_de_la_app(request), usuario_funciones(contexto))


def _respaldos(request: Request, contexto: ContextoAcceso) -> RespaldosEnAlmacen:
    return RespaldosEnAlmacen(almacen_de_la_app(request), usuario_almacen(contexto))


def _descargas(request: Request, contexto: ContextoAcceso) -> RegistroDescargasBd:
    return RegistroDescargasBd(transacciones_de(request, sesion_de(contexto)))


def _limitador(request: Request, nombre: str, intervalo_s: float) -> LimitadorFrecuencia:
    registro: RegistroDeLimitadores = request.app.state.limitadores
    return registro.obtener(nombre, intervalo_s, 1)


def _demasiadas(exc: Limitado, ruta: str, que: str) -> ErrorApi:
    registrar(logging.WARNING, "limite_de_frecuencia", ruta=ruta, motivo=exc.motivo)
    detalle = (
        f"Ya pidió {que} hace poco; espere {exc.espera_s} segundos."
        if exc.motivo == "por_usuario"
        else f"Hay otra solicitud de {que} en curso; intente de nuevo en unos segundos."
    )
    return ErrorApi(429, detalle, Codigo.DEMASIADAS_SOLICITUDES, {"Retry-After": str(exc.espera_s)})


# --- Configuración y errores del navegador (base) -------------------------------------------------------------------


@router.get(
    "/configuracion",
    response_model=ConfiguracionGeneralRespuesta,
    response_model_exclude_unset=True,
    summary="Configuración general (solo las columnas instaladas)",
)
async def configuracion(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()]
) -> ConfiguracionGeneralRespuesta:
    return ConfiguracionGeneralRespuesta.model_validate(await casos.configuracion(_repositorio(request, contexto)))


@router.patch(
    "/configuracion",
    status_code=204,
    response_class=Response,
    summary="Guarda cambios de la configuración (solo admin)",
)
async def guardar_configuracion(
    request: Request,
    cuerpo: CambiosConfiguracionEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)],
) -> Response:
    cambios = CambiosConfiguracion(
        dias_rojo=cuerpo.dias_rojo,
        correo_disciplinario=cuerpo.correo_disciplinario,
        resumen_activo=cuerpo.resumen_activo,
        avisos_activo=cuerpo.avisos_activo,
        avisos_copia_correo=cuerpo.avisos_copia_correo,
        firmante_planes_nombre=cuerpo.firmante_planes_nombre,
        firmante_planes_cargo=cuerpo.firmante_planes_cargo,
        avisos_req_activo=cuerpo.avisos_req_activo,
        avisos_req_copia_ci=cuerpo.avisos_req_copia_ci,
        avisos_req_a_dependencias=cuerpo.avisos_req_a_dependencias,
    )
    limpio = casos.revisar_configuracion(cambios)  # antes de abrir la base: un dato malo es 422 siempre
    await casos.guardar_configuracion(_repositorio(request, contexto), limpio)
    return Response(status_code=204)


@router.post(
    "/errores",
    status_code=204,
    response_class=Response,
    summary="Registra un error del navegador (toda sesión; 20 por hora en la base)",
)
async def registrar_error(
    request: Request, cuerpo: ErrorAppEntrada, contexto: Annotated[ContextoAcceso, acceso_sesion()]
) -> Response:
    await casos.registrar_error(_repositorio(request, contexto), cuerpo.mensaje, cuerpo.detalle)
    return Response(status_code=204)


# --- Funciones del servidor (proxy con el token del usuario) ----------------------------------------------------------


@router.post(
    "/resumen/prueba",
    response_model=ResumenRespuesta,
    summary="Envía el resumen semanal de prueba al correo de quien lo pide (solo admin)",
)
async def probar_resumen(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> ResumenRespuesta:
    try:
        async with _limitador(request, "sistema_resumen_prueba", INTERVALO_RESUMEN_S).turno(sesion_de(contexto).sub):
            resultado = await casos.probar_resumen(_funciones(request, contexto))
    except Limitado as exc:
        raise _demasiadas(exc, "/api/v1/sistema/resumen/prueba", "un resumen de prueba") from exc
    if resultado.error_correo is not None:
        raise ErrorApi(502, resultado.error_correo, Codigo.OTRO)
    return ResumenRespuesta(enviados=resultado.enviados)


@router.get(
    "/avisos/vista-previa",
    response_model=VistaPreviaRespuesta,
    summary="Lo que el aviso diario de planes enviaría hoy, sin enviar nada (solo admin)",
)
async def vista_previa_avisos(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> VistaPreviaRespuesta:
    v = await casos.vista_previa_avisos(_funciones(request, contexto))
    return VistaPreviaRespuesta(
        hoy=v.hoy,
        dia_habil=v.dia_habil,
        activo=v.activo,
        copia=v.copia,
        sin_dependencia=v.sin_dependencia,
        dependencias=[
            DependenciaAvisoRespuesta(dependencia=d.dependencia, previo=d.previo, atraso=d.atraso, correo=d.correo)
            for d in v.dependencias
        ],
    )


@router.get(
    "/avisos-requerimientos/vista-previa",
    response_model=VistaPreviaRequerimientosRespuesta,
    response_model_exclude_unset=True,
    summary="Lo que el aviso de vencimiento de requerimientos enviaría hoy, sin enviar nada (solo admin)",
)
async def vista_previa_avisos_requerimientos(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> VistaPreviaRequerimientosRespuesta:
    v = await casos.vista_previa_avisos_requerimientos(_funciones(request, contexto))
    respuesta = VistaPreviaRequerimientosRespuesta(
        hoy=v.hoy,
        dia_habil=v.dia_habil,
        activo=v.activo,
        copia_ci=v.copia_ci,
        copia_ci_requerimientos=v.copia_ci_requerimientos,
        administradores=v.administradores,
        sin_dependencia=v.sin_dependencia,
        dependencias=[
            DependenciaAvisoRequerimientosRespuesta(
                dependencia=d.dependencia, previo=d.previo, vencido=d.vencido, correo=d.correo
            )
            for d in v.dependencias
        ],
    )
    # Script 68: a_dependencias y columna_68 solo si la función los dio (la 3.0 pasa la respuesta tal cual); asignarlos
    # los marca como dados y response_model_exclude_unset deja fuera los que no.
    if v.a_dependencias is not None:
        respuesta.a_dependencias = v.a_dependencias
    if v.columna_68 is not None:
        respuesta.columna_68 = v.columna_68
    # Scripts 69 y 72: igual, solo los que la función dio (campo por campo: el candado de SQL no admite getattr)
    if v.copia_ci_vencidos is not None:
        respuesta.copia_ci_vencidos = v.copia_ci_vencidos
    if v.copia_ci_respondidos is not None:
        respuesta.copia_ci_respondidos = v.copia_ci_respondidos
    if v.dia_resumen is not None:
        respuesta.dia_resumen = v.dia_resumen
    if v.proximo_resumen is not None:
        respuesta.proximo_resumen = v.proximo_resumen
    if v.ultimo_resumen is not None:
        respuesta.ultimo_resumen = v.ultimo_resumen
    if v.columna_72 is not None:
        respuesta.columna_72 = v.columna_72
    return respuesta


@router.post(
    "/respaldos",
    response_model=RespaldoCreadoRespuesta,
    summary="Crea una copia de seguridad ahora (solo admin)",
)
async def crear_respaldo(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> RespaldoCreadoRespuesta:
    try:
        async with _limitador(request, "sistema_respaldo", INTERVALO_RESPALDO_S).turno(sesion_de(contexto).sub):
            creado = await casos.crear_respaldo(_funciones(request, contexto))
    except Limitado as exc:
        raise _demasiadas(exc, "/api/v1/sistema/respaldos", "una copia") from exc
    return RespaldoCreadoRespuesta(registros=creado.registros, kb=creado.kb)


# --- Copias guardadas (Storage con el token del usuario) ------------------------------------------------------------


@router.get(
    "/respaldos",
    response_model=list[ArchivoRespaldoRespuesta],
    summary="Copias guardadas (las 20 más recientes; solo admin)",
)
async def respaldos(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> list[ArchivoRespaldoRespuesta]:
    return [
        ArchivoRespaldoRespuesta(nombre=a.nombre, kb=a.kb) for a in await casos.respaldos(_respaldos(request, contexto))
    ]


@router.get(
    "/respaldos/{nombre}/enlace",
    response_model=EnlaceRespaldo,
    summary="Enlace de descarga (2 minutos) de una copia (solo admin)",
)
async def enlace_respaldo(
    request: Request,
    response: Response,
    nombre: NombreRespaldo,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)],
) -> EnlaceRespaldo:
    url = await casos.enlace_respaldo(_descargas(request, contexto), _respaldos(request, contexto), nombre)
    response.headers.update(SIN_CACHE)  # el enlace firmado da acceso a la copia completa durante 2 minutos
    return EnlaceRespaldo(url=url)


# --- Salud del sistema y cargas del Excel (base) ----------------------------------------------------------------------


@router.get(
    "/eventos",
    response_model=list[EventoSistemaRespuesta],
    summary="Errores y avisos sin revisar (los 20 más recientes; solo admin)",
)
async def eventos(
    request: Request, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> list[EventoSistemaRespuesta]:
    return [
        EventoSistemaRespuesta(
            id=e.id,
            created_at=e.created_at,
            origen=e.origen,
            nivel=e.nivel,
            mensaje=e.mensaje,
            detalle=e.detalle,
            usuario=e.usuario,
        )
        for e in await casos.eventos(_repositorio(request, contexto))
    ]


@router.patch(
    "/eventos/{evento_id}",
    status_code=204,
    response_class=Response,
    summary="Marca un evento como revisado (solo admin)",
)
async def marcar_revisado(
    request: Request,
    evento_id: IdEvento,
    cuerpo: RevisadoEntrada,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)],
) -> Response:
    await casos.marcar_revisado(_repositorio(request, contexto), evento_id)
    return Response(status_code=204)


@router.get(
    "/cargas",
    response_model=list[CargaRespuesta] | None,
    summary="Las 5 cargas más recientes del Excel de control (null si falta el script 16)",
)
async def ultimas_cargas(
    request: Request,
    contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN, Rol.ALCALDE, Rol.CONTROL_INTERNO)],
) -> list[CargaRespuesta] | None:
    cargas = await casos.ultimas_cargas(_repositorio(request, contexto))
    if cargas is None:
        return None
    return [
        CargaRespuesta(created_at=c.created_at, vigencias=c.vigencias, registros=c.registros, usuario=c.usuario)
        for c in cargas
    ]
