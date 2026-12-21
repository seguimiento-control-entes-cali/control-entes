"""Cuerpos y respuestas de la PARTE 4 de ``planes`` (B-36): modelos CERRADOS (``extra="forbid"``, ``strict=True``)
con SOLO lo que envía la 3.0. Mismos tipos y topes que la parte 2 (``esquemas_escritura.py``).

Fuentes de cada cuerpo (leídas el 8-dic-2026):

* importación: ``CargaPlan`` (``frontend/src/dominio/planes-importar.ts:1018-1052``) que arma ``cargaImportacion``
  (:1057-1105) y que ``Importar.tsx:136-140`` completa con ``requerimiento_id`` y ``fecha_radicacion_informe``
  (script 19 y 20), y la carga del «nuevo plan» de ``cargaNuevoPlan`` (``dominio/planes-norma.ts:239-299``), que
  agrega ``resolucion`` y ``plan_origen_id``. Esas 4 llaves son opcionales (la 3.0 no siempre las manda) y
  ``direccion_tecnica`` también (``PlanImp`` la declara opcional, :88). ``pm_importar`` (39:270-371) lee además
  ``nit``…; las que no llegan toman el valor por defecto que pone la función (``coalesce``);
* prórroga: ``Norma.tsx:307-318``; informe semestral: ``Norma.tsx:497-504``;
* resolución de la prórroga: ``Norma.tsx:403`` (``estado``, ``radicado`` sin puntos, ``fecha``);
* revisión de la formulación: ``Formulacion.tsx:181`` y :254 (``estado``, ``observacion``);
  SIA: ``Formulacion.tsx:267``.

Los estados («concedida», «validado»…) van como texto y los revisa la BASE con su propio mensaje («Estado de prórroga
no válido», 44:103; «Estado de revisión no válido», 40:262).

Dos holguras a propósito, porque así llegan desde la 3.0: (1) las fechas opcionales de la carga aceptan también
``""`` (``pm_importar`` las convierte con ``nullif(…, '')``, 39:324-328); (2) ``cantidad`` de la acción importada
admite ``null``: ``JSON.stringify`` convierte un ``NaN`` en ``null`` y ``pm_importar`` lo vuelve 100 (39:352).
"""

from __future__ import annotations

from typing import Annotated, Final

from pydantic import BaseModel, ConfigDict, Field

from control_entes.modules.planes.api.esquemas_escritura import (
    Connotaciones,
    Corto,
    Fecha,
    IdDependencia,
    Numero14,
    Numero18,
    Texto,
    Uuid,
)
from control_entes.modules.planes.dominio.parte4 import MAX_ACCIONES_POR_HALLAZGO, MAX_HALLAZGOS

_CERRADO = ConfigDict(extra="forbid", strict=True)
FechaOVacia = Annotated[str, Field(pattern=r"^(\d{4}-\d{2}-\d{2})?$")]
LARGO_BUSQUEDA: Final = 1000


# --- importación (pm_importar) ---------------------------------------------------------------------------------------
class AccionImportada(BaseModel):
    """``AccionCarga`` (``planes-importar.ts:1018-1035``)."""

    model_config = _CERRADO

    dependencia_id: IdDependencia | None
    responsable: Texto
    accion: Texto
    proposito: Texto
    actividad: Texto
    meta: Texto
    unidad_medida: Corto
    cantidad: Numero14 | None
    fuente_verificacion: Texto
    lugar_verificacion: Texto
    fecha_inicio: Fecha
    fecha_fin: Fecha | None
    avance: Numero14 | None
    fecha_corte: Fecha | None
    descripcion_avance: Texto
    obs_ci: Texto


class HallazgoImportado(BaseModel):
    """``HallazgoCarga`` (``planes-importar.ts:1036-1047``)."""

    model_config = _CERRADO

    numero: Corto
    descripcion: Texto
    causa: Texto
    efecto: Texto
    connotaciones: Connotaciones
    cuantia: Numero18 | None
    macroproceso: Texto
    dependencia_id: IdDependencia | None
    dependencia_texto: Texto
    acciones: Annotated[list[AccionImportada], Field(max_length=MAX_ACCIONES_POR_HALLAZGO)]


class PlanImportado(BaseModel):
    """``PlanImp & { ente_id }`` (``planes-importar.ts:70-89`` y :1050) con las 4 llaves que agregan ``Importar.tsx``
    y ``cargaNuevoPlan`` (opcionales)."""

    model_config = _CERRADO

    formato: Corto
    contraloria: Texto
    entidad: Texto
    nit: Corto
    representante_legal: Texto
    ordenador_gasto: Texto
    ejercicio: Texto
    tipo_ejercicio: Texto
    modalidad: Texto
    vigencia_pvcft: Texto
    periodo_auditado: Texto
    numero_informe: Texto
    radicado_orfeo: Corto
    fecha_informe: FechaOVacia | None
    fecha_suscripcion: Fecha
    estado: Corto
    observaciones: Texto
    ente_id: IdDependencia | None
    direccion_tecnica: Texto = ""
    requerimiento_id: Uuid | None = None
    fecha_radicacion_informe: FechaOVacia | None = None
    resolucion: Corto = ""
    plan_origen_id: Uuid | None = None


class CargaPlanCuerpo(BaseModel):
    """``CargaPlan`` (``planes-importar.ts:1048-1052``): lo que la 3.0 manda a ``pm_importar``."""

    model_config = _CERRADO

    archivo: Annotated[str, Field(max_length=LARGO_BUSQUEDA)]
    plan: PlanImportado
    hallazgos: Annotated[list[HallazgoImportado], Field(max_length=MAX_HALLAZGOS)]


def carga_recibida(cuerpo: CargaPlanCuerpo) -> dict[str, object]:
    """La carga TAL COMO llegó (solo las llaves recibidas, también las ``null``), para mandarla a ``pm_importar`` como
    la manda la 3.0 (``supabase/index.ts:870-874``, ``rpc('pm_importar', { p: carga })``)."""
    return cuerpo.model_dump(exclude_unset=True)


# --- prórrogas e informes semestrales --------------------------------------------------------------------------------
class ProrrogaNueva(BaseModel):
    """``VentanaProrroga`` (``Norma.tsx:307-318``)."""

    model_config = _CERRADO

    plan_id: Uuid
    accion_id: Uuid | None
    tipo: Corto
    corte: Fecha | None
    fecha_solicitud: Fecha
    radicado_solicitud: Corto
    fecha_vencimiento_anterior: Fecha
    fecha_nueva: Fecha
    estado: Corto
    observaciones: Texto


class ProrrogaCambios(BaseModel):
    """Las mismas columnas, opcionales (la 3.0 no edita prórrogas; la guarda del 44 decide qué se puede cambiar)."""

    model_config = _CERRADO

    plan_id: Uuid | None = None
    accion_id: Uuid | None = None
    tipo: Corto | None = None
    corte: Fecha | None = None
    fecha_solicitud: Fecha | None = None
    radicado_solicitud: Corto | None = None
    fecha_vencimiento_anterior: Fecha | None = None
    fecha_nueva: Fecha | None = None
    estado: Corto | None = None
    observaciones: Texto | None = None


class InformeNuevo(BaseModel):
    """``VentanaInforme`` (``Norma.tsx:497-504``)."""

    model_config = _CERRADO

    plan_id: Uuid
    corte: Fecha
    fecha_envio: Fecha
    radicado_orfeo: Corto
    documento_id: Uuid | None
    observaciones: Texto


class InformeCambios(BaseModel):
    model_config = _CERRADO

    plan_id: Uuid | None = None
    corte: Fecha | None = None
    fecha_envio: Fecha | None = None
    radicado_orfeo: Corto | None = None
    documento_id: Uuid | None = None
    observaciones: Texto | None = None


# --- funciones del módulo ---------------------------------------------------------------------------------------------
class ResolucionProrroga(BaseModel):
    """``resolverProrroga(id, estado, radicado, fecha)`` (``contratos/index.ts:344-349``; ``Norma.tsx:403``)."""

    model_config = _CERRADO

    estado: Corto
    radicado: Corto
    fecha: Fecha


class RevisionFormulacion(BaseModel):
    """``revisarFormulacion(hallazgoId, estado, observacion)`` (``contratos/index.ts:357-358``)."""

    model_config = _CERRADO

    estado: Corto
    observacion: Texto


class CargueSia(BaseModel):
    """``marcarSia(planId, fecha)`` (``contratos/index.ts:359-360``)."""

    model_config = _CERRADO

    fecha: Fecha


class ElementoPapeleraRespuesta(BaseModel):
    """Fila de ``pm_papelera()`` (20:300-302) con TODAS sus columnas; ``audit_id`` como texto, igual que la 3.0
    (``supabase/index.ts:856-859``: ``audit_id: String(x.audit_id)``)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    audit_id: str
    tabla: str
    registro_id: str
    plan_id: str
    descripcion: str
    eliminado_por: str
    eliminado_at: str
    dependientes: int
    motivo: str | None
    motivo_por: str | None


class Restaurado(BaseModel):
    """``restaurar(auditId)`` devuelve el texto de ``pm_restaurar`` («n registro(s) restaurado(s)», 20:372)."""

    resumen: str


class SiaMarcado(BaseModel):
    """``marcarSia`` devuelve cuántos hallazgos marcó (``pm_marcar_sia``, 28:341)."""

    hallazgos: int


class BusquedaInforme(BaseModel):
    model_config = _CERRADO

    contraloria: Annotated[str, Field(max_length=LARGO_BUSQUEDA)] = ""
    numero: Annotated[str, Field(max_length=LARGO_BUSQUEDA)] = ""


class InformeEncontrado(BaseModel):
    """Fila de ``pm_buscar_informe`` (39:251-252). La 3.0 usa ``plan_id``, ``ejercicio`` y ``creado_por``
    (``supabase/index.ts:709-720``); ``fecha_suscripcion`` también la devuelve la función."""

    model_config = ConfigDict(extra="forbid", strict=True)

    plan_id: str
    ejercicio: str
    creado_por: str
    fecha_suscripcion: str
