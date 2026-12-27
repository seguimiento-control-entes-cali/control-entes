"""Rutas de ``historico`` (B-32; DISENO_BACKEND §11, «historico»).

Ruta → contrato de la 3.0 (``frontend/src/datos/contratos/index.ts``) → roles (fuente):

* ``GET /radicados`` → ``radicados()`` (:160) → cualquier rol; filas por ``hist_read`` (``03_historico.sql:44-48``) y
  cierres por ``req_read`` (``01_schema.sql:354-357``);
  con ``?vigencia=``, ``?desde=`` y ``?limite=`` (opcionales, aditivos): una PARTE exacta de esa lista (por vigencia
  y/o página; RENDIMIENTO_X100.md §5); sin ellos, la respuesta es la de siempre;
  la lista completa lleva ``ETag`` y, si el cliente manda esa etiqueta en ``If-None-Match`` y nada cambió, responde 304
  sin cuerpo (RENDIMIENTO_X100.md §6);
* ``POST /cargas`` → ``cargarVigencias(c)`` (:165-170) → SOLO admin (``cargar_historico``,
  ``16_carga_excel.sql:49-51``),
  con LÍMITE DE FRECUENCIA por copia: una carga por usuario cada ``INTERVALO_CARGA_S`` y ``SIMULTANEAS_CARGA`` a la vez
  (valores PROVISIONALES, a medir en la prueba de carga B-44; superarlo responde 429 con ``Retry-After``).

La carga BORRA y reinserta las vigencias (``16:63``): va en una sola transacción con el usuario fijado (ver
``infraestructura/repositorio_bd.py``). Los textos de error de la base llegan tal cual (422). El cuerpo es el del
contrato (``FilaHistorico``, ``frontend/src/dominio/excel-control/lectura.ts:397-419``) y se rechazan los campos
desconocidos; las fechas deben ser ``AAAA-MM-DD`` y los enteros caben en ``int`` de PostgreSQL.

B-38: el ``asunto`` (``asu``) pasa por la política del asunto (``shared/enmascarado.POLITICA_ASUNTO_VIGENTE``, ruta
``historico.radicados``). Mientras Erika no decida P-09 la política es la PARIDAD de hoy: todos los roles lo reciben
completo, igual que la base a la 3.0 (que lo oculta en el navegador al mostrarlo y exportarlo).
"""

from __future__ import annotations

import logging
import re
from datetime import date
from typing import Annotated, Final

from fastapi import APIRouter, Header, Query, Request, Response
from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.limite_frecuencia import Limitado, LimitadorFrecuencia, RegistroDeLimitadores
from control_entes.core.permisos import ContextoAcceso, acceso_cualquier_rol, acceso_roles, sesion_de
from control_entes.core.registro import registrar
from control_entes.core.sesion import Rol
from control_entes.core.tope_cuerpo import tope_de_cuerpo
from control_entes.core.transacciones import transacciones_de
from control_entes.modules.historico.aplicacion import casos
from control_entes.modules.historico.dominio.modelos import Carga, FilaCarga, Parte
from control_entes.modules.historico.infraestructura.repositorio_bd import RepositorioHistoricoBd
from control_entes.shared import enmascarado

router = APIRouter(prefix="/api/v1/historico", tags=["historico"])

INTERVALO_CARGA_S: Final = 30.0
SIMULTANEAS_CARGA: Final = 1
_NOMBRE_LIMITADOR: Final = "historico.cargas"
_RE_FECHA: Final = re.compile(r"\d{4}-\d{2}-\d{2}")

# Topes de defensa (la base no limita el largo de estas columnas). Los 3 Excel de control reales suman 3568 registros
# (CLAUDE.md, «PRIORIDAD ALTA»): 50 000 filas deja margen de sobra.
MAXIMO_FILAS: Final = 50_000
MAXIMO_VIGENCIAS: Final = 20
LARGO_CORTO: Final = 2_000
LARGO_LARGO: Final = 20_000
# Tope de BYTES del cuerpo de la carga (O2, DISENO_BACKEND §22.3): 1 KiB por fila × MAXIMO_FILAS = 51 200 000 bytes
# (48,8 MB). Medido el 8-dic-2026: las 2568 filas ficticias de datos/demo/historico.json, con la forma de
# FilaHistoricoEntrada, miden 658 bytes por fila en JSON; los 3 Excel reales suman 3568 registros (unos 2,3 MB).
TOPE_BYTES_CARGA: Final = MAXIMO_FILAS * 1024
MENSAJE_CARGA_GRANDE: Final = "La carga es demasiado grande para enviarla de una vez: cárguela por vigencias"

# Lectura por partes (docs/backend/RENDIMIENTO_X100.md §5; ``dominio/modelos.py``, «Lectura por partes»). Con ×100
# (365 100 filas) la lista completa de supervisión mide 117,7 MB; una vigencia ×100 son ~61 000 filas (~20 MB). El tope
# deja que una vigencia ×100 quepa en una sola página y que una página sin vigencia mida ~1/4 de la lista ×100.
LIMITE_MAXIMO: Final = 100_000
VigenciaParte = Annotated[
    int | None,
    Query(ge=1, le=9999, description="Solo las filas de esta vigencia (año), con su `i` de la lista completa"),
]
DesdeParte = Annotated[
    int | None,
    Query(ge=0, le=2_147_483_647, description="Primera posición `i` de la lista completa que se quiere (cursor)"),
]
LimiteParte = Annotated[
    int | None, Query(ge=1, le=LIMITE_MAXIMO, description=f"Filas como máximo (1 a {LIMITE_MAXIMO})")
]
# La etiqueta que esta ruta entrega (``<huella>-<huella>``), también como ``W/"…"``: un intermediario que comprime la
# respuesta la vuelve «débil». Cualquier otra cosa en ``If-None-Match`` se ignora (respuesta completa).
_RE_ETIQUETA: Final = re.compile(r'"([0-9a-f]{32}-[0-9a-f]{32})"')
SiNoCoincide = Annotated[
    str | None,
    Header(alias="If-None-Match", description="`ETag` de la lista completa que el cliente ya tiene en memoria"),
]

Corto = Annotated[str, Field(max_length=LARGO_CORTO)]
Largo = Annotated[str, Field(max_length=LARGO_LARGO)]
Entero = Annotated[int, Field(strict=True, ge=-2_147_483_648, le=2_147_483_647)]  # int de PostgreSQL


def _fecha_iso(valor: object) -> date:
    """Solo el texto ``AAAA-MM-DD`` de una fecha que exista (``2019-02-30`` o ``20190301`` se rechazan): 422 antes de
    tocar la base."""
    if not isinstance(valor, str) or not _RE_FECHA.fullmatch(valor):
        raise ValueError("Fecha no válida: se espera AAAA-MM-DD")
    return date.fromisoformat(valor)


Fecha = Annotated[date, BeforeValidator(_fecha_iso)]


class RadicadoRespuesta(BaseModel):
    """``RadicadoHistorico`` de la 3.0 (``frontend/src/dominio/historico.ts:34-55``). ``cerradaApp`` siempre va (la
    3.0 la omite cuando es falsa)."""

    i: int
    v: int
    rad: str | None
    ente: str
    orfE: str | None
    rec: str | None
    org: str
    niv: str
    asu: str | None
    term: int | None
    fmax: str | None
    orfR: str | None
    fresp: str | None
    resp: int
    opo: int
    ret: int | None
    tiem: int | None
    cerradaApp: bool
    regApp: bool  # registrado a mano en la app (completarHistorico); la 3.0 la omite cuando es falsa


class RadicadosRespuesta(BaseModel):
    """``{ filas, corte, hoy }`` (``HistoricoAlDia`` de ``frontend/src/dominio/historico.ts``): ``corte`` = el del Excel
    de control; ``hoy`` = la fecha de Colombia a la que se calcularon los estados de los abiertos."""

    filas: list[RadicadoRespuesta]
    corte: str
    hoy: str | None


class FilaHistoricoEntrada(BaseModel):
    """``FilaHistorico`` de la 3.0 (``lectura.ts:397-419``): todos los campos son obligatorios (algunos admiten
    ``null``), como en el contrato."""

    model_config = ConfigDict(extra="forbid")

    vigencia: Entero
    hoja_excel: Corto
    radicacion_ente: Corto | None
    ente: Corto | None
    orfeo_entrada: Corto | None
    fecha_recibo: Fecha | None
    organismo: Corto
    tipo_organismo: Corto
    asunto: Largo | None
    termino_dias_habiles: Entero | None
    fecha_maxima: Fecha | None
    orfeo_respuesta: Corto | None
    fecha_respuesta: Fecha | None
    respondio: Corto
    tardia: Corto
    oportunidad: Corto
    retraso_dias_habiles: Entero | None
    dias_habiles_responder: Entero | None
    estado_excel: Corto | None
    observaciones: Largo | None
    fila_excel: Entero


class CargaEntrada(BaseModel):
    """Cuerpo de ``cargarVigencias`` (``contratos/index.ts:165-170``)."""

    model_config = ConfigDict(extra="forbid")

    vigencias: Annotated[list[Entero], Field(max_length=MAXIMO_VIGENCIAS)]
    archivos: Annotated[list[Corto], Field(max_length=MAXIMO_VIGENCIAS)]
    corte: Annotated[str, Field(max_length=10)]
    filas: Annotated[list[FilaHistoricoEntrada], Field(max_length=MAXIMO_FILAS)]


class ResultadoCargaRespuesta(BaseModel):
    """``ResultadoCargaExcel`` de la 3.0 (``contratos/index.ts:173-180``; ``demo`` es solo de la demostración) más el
    conteo por oportunidad antes y después que devuelve la base (``16_carga_excel.sql:117-120``)."""

    registros: int
    abiertos_nuevos: int
    abiertos_retirados: int
    abiertos_conservados_con_escalamiento: int
    respuestas_app_sin_caso: int
    antes: dict[str, int]
    despues: dict[str, int]


def _repositorio(request: Request, contexto: ContextoAcceso) -> RepositorioHistoricoBd:
    return RepositorioHistoricoBd(transacciones_de(request, sesion_de(contexto)))


def _limitador(request: Request) -> LimitadorFrecuencia:
    """Uno por aplicación (``app.state.limitadores``), por copia, como el de la auditoría (P-10)."""
    registro: RegistroDeLimitadores = request.app.state.limitadores
    return registro.obtener(_NOMBRE_LIMITADOR, INTERVALO_CARGA_S, SIMULTANEAS_CARGA)


@router.get(
    "/radicados",
    response_model=RadicadosRespuesta,
    summary="Radicados del histórico que el usuario puede ver, con los cierres de la app, y la fecha de corte",
    description=(
        "Sin parámetros: la lista COMPLETA (contrato de la 3.0). Con `vigencia`, `desde` o `limite`: una PARTE exacta "
        "de esa lista (mismas filas, misma `i`, mismos bytes): las filas con `i >= desde` (y `v = vigencia` si se "
        f"indica), las primeras `limite` (por defecto y como máximo {LIMITE_MAXIMO}). Si la parte trae `limite` filas "
        "puede haber más: la siguiente página empieza en la última `i` + 1. El `corte` es el de las filas de la parte "
        "(el de la lista completa es el mayor de los cortes de sus partes). La lista completa lleva `ETag`: si el "
        "cliente la devuelve en `If-None-Match` y nada cambió para ese usuario, la respuesta es 304 sin cuerpo. Los "
        "abiertos llevan su estado a la fecha de hoy (`hoy`, Colombia); la lista completa incluye al final lo "
        "registrado a mano en la app (`regApp`), unido por radicado sin doble conteo; las partes, solo el Excel."
    ),
    responses={304: {"description": "La lista completa no ha cambiado (`If-None-Match` es su `ETag` actual)"}},
)
async def radicados(
    request: Request,
    contexto: Annotated[ContextoAcceso, acceso_cualquier_rol()],
    vigencia: VigenciaParte = None,
    desde: DesdeParte = None,
    limite: LimiteParte = None,
    si_no_coincide: SiNoCoincide = None,
) -> RadicadosRespuesta | Response:
    ruta_asunto = enmascarado.RutaAsunto.HISTORICO_RADICADOS
    repositorio = _repositorio(request, contexto)
    parte = (
        None
        if vigencia is None and desde is None and limite is None
        else Parte(vigencia=vigencia, desde=desde or 0, limite=limite or LIMITE_MAXIMO)
    )
    if enmascarado.POLITICA_ASUNTO_VIGENTE.entrega_completo(ruta_asunto, contexto.rol):
        # Rendimiento ×100 (docs/backend/RENDIMIENTO_X100.md): sin asunto que ocultar, la base arma el JSON y aquí no
        # se recorre fila por fila (con 365 100 filas eso bloqueaba la copia del backend 6,7 s). Mismo contenido.
        if parte is None:
            conocida = _RE_ETIQUETA.search(si_no_coincide or "")
            lectura = await casos.radicados_json(repositorio, conocida[1] if conocida else None)
            cabeceras = {"ETag": f'"{lectura.etiqueta}"'}
            if lectura.cuerpo is None:
                return Response(status_code=304, headers=cabeceras)
            return Response(content=lectura.cuerpo, media_type="application/json", headers=cabeceras)
        return Response(content=await casos.radicados_json_parte(repositorio, parte), media_type="application/json")
    if parte is None:
        resultado = await casos.radicados(repositorio)
    else:
        resultado = await casos.radicados_parte(repositorio, parte)
    return RadicadosRespuesta(
        filas=[
            RadicadoRespuesta(
                i=r.i,
                v=r.v,
                rad=r.rad,
                ente=r.ente,
                orfE=r.orfE,
                rec=r.rec,
                org=r.org,
                niv=r.niv,
                asu=enmascarado.POLITICA_ASUNTO_VIGENTE.asunto_para(ruta_asunto, contexto.rol, r.asu),
                term=r.term,
                fmax=r.fmax,
                orfR=r.orfR,
                fresp=r.fresp,
                resp=r.resp,
                opo=r.opo,
                ret=r.ret,
                tiem=r.tiem,
                cerradaApp=r.cerradaApp,
                regApp=r.regApp,
            )
            for r in resultado.filas
        ],
        corte=resultado.corte,
        hoy=resultado.hoy,
    )


@router.post(
    "/cargas",
    response_model=ResultadoCargaRespuesta,
    openapi_extra=tope_de_cuerpo(TOPE_BYTES_CARGA, MENSAJE_CARGA_GRANDE),
    summary="Reemplaza las vigencias del histórico con lo leído del Excel de control (Super administrador)",
)
async def cargar(
    request: Request, cuerpo: CargaEntrada, contexto: Annotated[ContextoAcceso, acceso_roles(Rol.ADMIN)]
) -> ResultadoCargaRespuesta:
    sesion = sesion_de(contexto)
    carga = Carga(
        vigencias=list(cuerpo.vigencias),
        archivos=list(cuerpo.archivos),
        corte=cuerpo.corte,
        filas=[FilaCarga(**f.model_dump()) for f in cuerpo.filas],
    )
    try:
        async with _limitador(request).turno(sesion.sub):
            r = await casos.cargar(_repositorio(request, contexto), carga)
    except Limitado as exc:
        registrar(logging.WARNING, "limite_de_frecuencia", ruta="/api/v1/historico/cargas", motivo=exc.motivo)
        detalle = (
            f"Ya cargó el Excel hace poco; espere {exc.espera_s} segundos."
            if exc.motivo == "por_usuario"
            else "Hay otra carga del Excel en curso; intente de nuevo en unos segundos."
        )
        raise ErrorApi(429, detalle, Codigo.DEMASIADAS_SOLICITUDES, {"Retry-After": str(exc.espera_s)}) from exc
    return ResultadoCargaRespuesta(
        registros=r.registros,
        abiertos_nuevos=r.abiertos_nuevos,
        abiertos_retirados=r.abiertos_retirados,
        abiertos_conservados_con_escalamiento=r.abiertos_conservados_con_escalamiento,
        respuestas_app_sin_caso=r.respuestas_app_sin_caso,
        antes=r.antes,
        despues=r.despues,
    )
