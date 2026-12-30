"""Cuerpos de las escrituras de ``planes`` (B-36, parte 2): un modelo CERRADO por tipo y operación.

Solo las columnas que escriben las pantallas de la 3.0 (fuentes en ``dominio/escrituras.py``); ``extra="forbid"``: una
columna que no está aquí (``id``, ``formulacion_estado``, ``avance``, ``created_by``…)
responde 422 sin llegar a la base.
``strict=True``: un número no se acepta como texto ni un booleano como número. Las fechas van como ``AAAA-MM-DD`` y los
ids como texto UUID; los convierte ``dominio.escrituras.valor_para_bd``. Los topes de largo y de rango son defensa
contra cuerpos enormes y contra números que no caben en la columna (``numeric(14,2)``, ``integer``…); las reglas de
negocio (qué valores valen, quién puede) las decide la base.

Al crear, todos los campos son obligatorios (son los que la 3.0 manda siempre al crear); al actualizar, todos son
opcionales y solo cambian los que llegan (``model_fields_set``). Un nulo en una columna que no lo admite se rechaza con
422 (``valor_para_bd``, según la huella).
"""

from __future__ import annotations

from typing import Annotated, Any, Final

from pydantic import BaseModel, ConfigDict, Field

LARGO_TEXTO: Final = 50_000
LARGO_CORTO: Final = 200

Texto = Annotated[str, Field(max_length=LARGO_TEXTO)]
Corto = Annotated[str, Field(max_length=LARGO_CORTO)]
# Script 60: motivo del cierre o de la eliminación (la base exige 10 a 1000 caracteres sin los espacios de los bordes)
Motivo = Annotated[str, Field(max_length=1000)]
Fecha = Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}$")]
FechaHora = Annotated[str, Field(max_length=40)]
Uuid = Annotated[str, Field(pattern=r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")]
Numero14 = Annotated[float, Field(gt=-1e12, lt=1e12, allow_inf_nan=False)]  # numeric(14,2)
Numero18 = Annotated[float, Field(gt=-1e16, lt=1e16, allow_inf_nan=False)]  # numeric(18,2)
Numero6 = Annotated[float, Field(gt=-1e4, lt=1e4, allow_inf_nan=False)]  # numeric(6,2)
Entero = Annotated[int, Field(ge=-2_147_483_648, le=2_147_483_647)]  # integer
EnteroCorto = Annotated[int, Field(ge=-32_768, le=32_767)]  # smallint
IdDependencia = Annotated[int, Field(ge=1, le=9_223_372_036_854_775_807)]  # bigint
Connotaciones = Annotated[list[Annotated[str, Field(max_length=40)]], Field(max_length=10)]

_CERRADO = ConfigDict(extra="forbid", strict=True)


# --- plan (pm_planes) --------------------------------------------------------------------------------------------
class PlanNuevo(BaseModel):
    """``VentanaPlan`` al crear (``frontend/src/features/planes/Formularios.tsx:122-181``)."""

    model_config = _CERRADO

    formato: Corto
    contraloria: Texto
    ejercicio: Texto
    tipo_ejercicio: Texto
    fecha_suscripcion: Fecha
    vigencia_pvcft: Texto
    periodo_auditado: Texto
    modalidad: Texto
    nit: Corto
    numero_informe: Texto
    fecha_informe: Fecha | None
    radicado_orfeo: Corto
    estado: Corto
    resolucion: Corto
    fecha_radicacion_informe: Fecha | None
    direccion_tecnica: Texto
    requerimiento_id: Uuid | None
    entidad: Texto
    representante_legal: Texto
    ordenador_gasto: Texto
    observaciones: Texto
    # Script 60: un plan que se crea ya «Cerrado» lleva su motivo (``Formularios.tsx``, ``cierra`` también al crear; la
    # base lo exige también en el ``insert``, ``60_motivo_cierre_y_eliminacion.sql:119``). Si no llega, queda nulo.
    cierre_motivo: Motivo | None = None


class PlanCambios(BaseModel):
    """``VentanaPlan`` al editar, ``Evaluacion.tsx:120``, ``Oficio.tsx:60`` y ``Oficio.tsx:136-140``."""

    model_config = _CERRADO

    formato: Corto | None = None
    contraloria: Texto | None = None
    ejercicio: Texto | None = None
    tipo_ejercicio: Texto | None = None
    fecha_suscripcion: Fecha | None = None
    vigencia_pvcft: Texto | None = None
    periodo_auditado: Texto | None = None
    modalidad: Texto | None = None
    nit: Corto | None = None
    numero_informe: Texto | None = None
    fecha_informe: Fecha | None = None
    radicado_orfeo: Corto | None = None
    estado: Corto | None = None
    resolucion: Corto | None = None
    fecha_radicacion_informe: Fecha | None = None
    direccion_tecnica: Texto | None = None
    requerimiento_id: Uuid | None = None
    entidad: Texto | None = None
    representante_legal: Texto | None = None
    ordenador_gasto: Texto | None = None
    observaciones: Texto | None = None
    puntaje_cgsc: Numero6 | None = None
    eval_cgsc_fecha: Fecha | None = None
    # Script 43: quién firmó el plan (la base exige 5 a 200 y 3 a 200 caracteres al registrar la suscripción)
    suscrito_nombre: Corto | None = None
    suscrito_cargo: Corto | None = None
    # Script 60: motivo del cierre (la base exige 10 a 1000 caracteres al pasar a «cerrado»)
    cierre_motivo: Motivo | None = None


# --- hallazgo (pm_hallazgos) -------------------------------------------------------------------------------------
class HallazgoNuevo(BaseModel):
    """``VentanaHallazgo`` al crear (``Formularios.tsx``). ``dependencia_id``: la dependencia que lo formula; la base
    admite nulo (``18:11``) y la ventana la pide siempre."""

    model_config = _CERRADO

    plan_id: Uuid
    numero: Corto
    descripcion: Texto
    causa: Texto
    efecto: Texto
    connotaciones: Connotaciones
    cuantia: Numero18 | None
    macroproceso: Texto
    dependencia_id: IdDependencia | None
    orden: Entero


class HallazgoCambios(BaseModel):
    """``VentanaHallazgo`` al editar, ``Evaluacion.tsx:126-134`` y ``VentanaAnalisis`` (``Formulacion.tsx:241``).
    ``dependencia_id``: la base solo la deja cambiar a Control Interno o al Super administrador, en borrador o devuelto,
    y completarla en uno validado que no la tiene (``pm_hallazgos_integridad_guard``, scripts 50 y 55)."""

    model_config = _CERRADO

    plan_id: Uuid | None = None
    numero: Corto | None = None
    descripcion: Texto | None = None
    causa: Texto | None = None
    efecto: Texto | None = None
    connotaciones: Connotaciones | None = None
    cuantia: Numero18 | None = None
    macroproceso: Texto | None = None
    dependencia_id: IdDependencia | None = None
    eval_cgsc: Corto | None = None
    eval_cgsc_obs: Texto | None = None
    eval_cgsc_fecha: Fecha | None = None
    causa_metodo: Corto | None = None
    causa_raiz: Texto | None = None
    causa_detalle: dict[str, Any] | None = None


# --- acción (pm_acciones) ----------------------------------------------------------------------------------------
class AccionNueva(BaseModel):
    """``VentanaAccion`` al crear (``Formularios.tsx:523-572``)."""

    model_config = _CERRADO

    plan_id: Uuid
    hallazgo_id: Uuid
    accion: Texto
    proposito: Texto
    actividad: Texto
    meta: Texto
    unidad_medida: Corto
    cantidad: Numero14
    fecha_inicio: Fecha
    fecha_fin: Fecha
    dependencia_id: IdDependencia | None
    responsable: Texto
    fuente_verificacion: Texto
    lugar_verificacion: Texto
    orden: Entero


class AccionCambios(BaseModel):
    """``VentanaAccion`` al editar, calificación (``Formularios.tsx:979``), observación de Control Interno (:1043-1049
    y :1104) y verificación del DACI (``SeguimientoDaci.tsx:127``)."""

    model_config = _CERRADO

    plan_id: Uuid | None = None
    hallazgo_id: Uuid | None = None
    accion: Texto | None = None
    proposito: Texto | None = None
    actividad: Texto | None = None
    meta: Texto | None = None
    unidad_medida: Corto | None = None
    cantidad: Numero14 | None = None
    fecha_inicio: Fecha | None = None
    fecha_fin: Fecha | None = None
    dependencia_id: IdDependencia | None = None
    responsable: Texto | None = None
    fuente_verificacion: Texto | None = None
    lugar_verificacion: Texto | None = None
    cal_cumplimiento: EnteroCorto | None = None
    cal_efectividad: EnteroCorto | None = None
    obs_ci: Texto | None = None
    obs_ci_estado: Corto | None = None
    obs_ci_at: FechaHora | None = None
    daci_verificacion: Corto | None = None
    daci_fecha: Fecha | None = None
    daci_observacion: Texto | None = None
    daci_por: Corto | None = None


# --- traslado (pm_traslados) -------------------------------------------------------------------------------------
class TrasladoNuevo(BaseModel):
    """``VentanaTraslado`` (``Traslados.tsx:132-145``), igual al crear y al editar."""

    model_config = _CERRADO

    plan_id: Uuid
    hallazgo_id: Uuid
    tipo: Corto
    estado: Corto
    destino: Texto
    radicado: Corto
    fecha: Fecha | None
    observaciones: Texto


class TrasladoCambios(BaseModel):
    model_config = _CERRADO

    plan_id: Uuid | None = None
    hallazgo_id: Uuid | None = None
    tipo: Corto | None = None
    estado: Corto | None = None
    destino: Texto | None = None
    radicado: Corto | None = None
    fecha: Fecha | None = None
    observaciones: Texto | None = None


class MotivoEliminacion(BaseModel):
    """Script 60: cuerpo de ``POST …/eliminacion`` (``eliminar(tipo, id, motivo)`` de la 3.0). La base exige 10 a 1000
    caracteres sin contar espacios al inicio y al final (``pm_eliminar_con_motivo``); aquí solo el tope de largo."""

    model_config = _CERRADO

    motivo: Motivo


class Guardado(BaseModel):
    """Respuesta de crear y actualizar: el id, como ``guardar`` de la 3.0 (``contratos/index.ts:311-315``)."""

    id: str


def recibidos(cuerpo: BaseModel) -> dict[str, object]:
    """Solo los campos que llegaron en el cuerpo (también los que llegaron con ``null``)."""
    return cuerpo.model_dump(include=cuerpo.model_fields_set)
