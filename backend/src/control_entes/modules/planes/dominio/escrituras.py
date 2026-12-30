"""Tipos y reglas de las ESCRITURAS de ``planes`` (B-36, parte 2 de 4; sin web ni base).

Contrato de la 3.0 (``frontend/src/datos/contratos/index.ts:311-319``): ``guardar(tipo, datos, id?)``,
``eliminar(tipo, id)`` y ``eliminarPlan(id)``; implementación con PostgREST en ``frontend/src/datos/supabase/
index.ts:631-652`` (``insert``/``update``/``delete`` en ``TABLA_PLANES[tipo]``, :108-115, y la RPC
``pm_eliminar_plan``). Aquí solo los tipos ``plan``, ``hall``, ``acc`` y ``tras``; ``pror`` e ``inf`` van en las partes
4 y 3 (``docs/backend/B36_PLANES.md`` §2).

QUÉ COLUMNAS SE ESCRIBEN. No un diccionario libre (la 3.0 manda ``Record<string, unknown>``), sino SOLO las columnas que
las pantallas de la 3.0 escriben (leídas el 7-dic-2026):

* plan: ``VentanaPlan`` (``features/planes/Formularios.tsx:122-181``, el formulario completo al crear y al editar),
  ``Evaluacion.tsx:120`` (``puntaje_cgsc``, ``eval_cgsc_fecha``), ``Oficio.tsx:60`` (``requerimiento_id``) y
  ``Oficio.tsx:136-140`` (``estado``, ``fecha_suscripcion``, ``radicado_orfeo``);
* hallazgo: ``VentanaHallazgo`` (``Formularios.tsx``; ``orden`` solo al crear; ``dependencia_id``, al crear o al
  cambiarla), ``Evaluacion.tsx:126-134`` (``eval_cgsc*``) y ``Formulacion.tsx:241`` con ``VentanaAnalisis`` (:295,
  ``causa_metodo``, ``causa_raiz``, ``causa_detalle``);
* acción: ``VentanaAccion`` (``Formularios.tsx:523-572``; ``orden`` solo al crear), calificación (:979), observación
  de Control Interno (:1043-1049 y :1104) y verificación del DACI (``SeguimientoDaci.tsx:127``,
  ``dominio/seguimiento-daci.ts:47-60``);
* traslado: ``Traslados.tsx:132-145`` (igual al crear y al editar).

Al CREAR se exigen todas las columnas que la 3.0 manda al crear (las demás toman el valor por defecto de la base); al
ACTUALIZAR, cualquier subconjunto de las columnas de actualización (solo cambian las que llegan, como ``update`` de
PostgREST). Las que llena la base (``id``, ``created_*``, ``updated_at``, ``formulacion_*``, ``sia_cargado_at``,
``avance``, ``fecha_corte``…) NO se aceptan: un cuerpo con ellas responde 422 (``extra="forbid"`` en la API).

QUIÉN PUEDE. Lo decide la BASE (políticas ``pm_*_ins/upd/del``, ``pm_tras_write`` y los disparadores
``pm_planes_rol_guard``, ``pm_planes_suscribir_guard`` (H1), ``pm_hallazgos_rol_guard`` y ``pm_acciones_rol_guard``
del 40, más ``pm_acciones_guard`` y ``pm_borrado_guard`` del 13). Aquí no se repite ninguna de esas reglas.

Textos de error: los de ``errorPlanes`` de la 3.0 (``index.ts:117-123``) y ``errorRequerimiento`` (:96-106), y los de
la base tal cual (``raise exception``).
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Final, Literal, Protocol
from uuid import UUID

from control_entes.modules.planes.dominio.modelos import (
    COLUMNAS_ACCIONES,
    COLUMNAS_HALLAZGOS,
    COLUMNAS_PLANES,
    COLUMNAS_TRASLADOS,
    Columna,
)
from control_entes.shared.errores import DatosRechazados

Tipo = Literal["plan", "hall", "acc", "tras"]
TipoBorrable = Literal["hall", "acc", "tras"]
# Script 60: lo que se elimina con motivo (los valores son los de ``pm_eliminar_con_motivo``)
TipoConMotivo = Literal["plan", "hall", "acc"]
# «hecho»: la base cambió la fila; «no_visible»: la fila no existe o la RLS no la deja ver (404, sin revelar nada);
# «sin_permiso»: la fila se ve pero la política de escritura no la deja cambiar (403, texto de la 3.0);
# «conflicto»: llegó la versión con que se abrió el formulario y otra persona cambió la fila después (409).
Resultado = Literal["hecho", "no_visible", "sin_permiso", "conflicto"]
# Ediciones a la vez (PR #254): tipos cuya actualización puede llevar la versión (``updated_at``) con que se abrió el
# formulario, como ``guardar(tipo, datos, id, version)`` de la 3.0 (``frontend/src/datos/supabase/index.ts``,
# ``guardar``: ``conVersion`` solo para plan, hallazgo y acción).
TIPOS_CON_VERSION: Final[frozenset[str]] = frozenset({"plan", "hall", "acc"})

# Textos de errorPlanes (index.ts:118-121) y errorRequerimiento (index.ts:102-103).
MENSAJE_HALLAZGO_REPETIDO: Final = "Ya existe un hallazgo con ese número en el plan"
MENSAJE_FECHAS_ACCION: Final = "La fecha de terminación no puede ser anterior a la de inicio"
MENSAJE_SIN_PERMISO: Final = "Tu rol no tiene permiso para esta operación"
# Textos propios del backend (la 3.0 mostraría el texto de PostgreSQL en inglés, o nada: ver «diferencias»).
MENSAJE_NO_EXISTE: Final = "El registro no existe"
MENSAJE_ACCION_AJENA: Final = (
    "No se guardó la acción: no tiene permiso para agregarla a ese hallazgo, porque es de otra dependencia o no "
    "pertenece a este plan."
)
MENSAJE_LLAVE: Final = "El plan, el hallazgo, la dependencia o el oficio indicado no existe"
MENSAJE_NADA_QUE_GUARDAR: Final = "No hay datos para guardar"
MENSAJE_FECHA: Final = "Las fechas deben ser AAAA-MM-DD válidas"
MENSAJE_FECHA_HORA: Final = "La fecha y hora debe ser ISO 8601 con zona horaria"
MENSAJE_IDENTIFICADOR: Final = "El identificador no es válido"
MENSAJE_NUMERO: Final = "Se esperaba un número"
MENSAJE_NO_NULO: Final = "El campo {columna} no puede quedar vacío"
MENSAJE_SIN_VERSION: Final = "Este registro no se guarda con versión"
# Texto EXACTO de ``MENSAJE_CONFLICTO`` de la 3.0 (``frontend/src/datos/contratos/index.ts``); la prueba
# ``test_el_conflicto_tiene_el_texto_de_la_3_0`` lo compara con ese archivo.
MENSAJE_CONFLICTO: Final = (
    "Otra persona cambió este registro después de que usted lo abrió. No se guardó su cambio para no borrar el de "
    "ella: cierre la ventana, revise los datos actualizados y vuelva a hacer su cambio."
)

MENSAJES_DE_RESTRICCION: Final[dict[str, str]] = {
    "pm_hallazgos_numero_unq": MENSAJE_HALLAZGO_REPETIDO,  # 13_planes_mejoramiento.sql:58
    "pm_acciones_fechas_ok": MENSAJE_FECHAS_ACCION,  # 13:82
}

# Columnas que escribe cada tipo (ver el docstring). El ORDEN es el de los parámetros del SQL del repositorio
# (``infraestructura/escrituras_bd.py``); ``tests/unit/test_planes_escrituras.py`` lo comprueba.
CREAR_PLAN: Final[tuple[str, ...]] = (
    "formato",
    "contraloria",
    "ejercicio",
    "tipo_ejercicio",
    "fecha_suscripcion",
    "vigencia_pvcft",
    "periodo_auditado",
    "modalidad",
    "nit",
    "numero_informe",
    "fecha_informe",
    "radicado_orfeo",
    "estado",
    "resolucion",
    "fecha_radicacion_informe",
    "direccion_tecnica",
    "requerimiento_id",
    "entidad",
    "representante_legal",
    "ordenador_gasto",
    "observaciones",
    # Script 60: un plan creado ya «Cerrado» lleva su motivo (60:119 lo exige también al insertar). Opcional al crear
    # (``OPCIONALES_AL_CREAR``): si no llega va nulo, que es el valor por defecto de la columna (60:101).
    "cierre_motivo",
)
OPCIONALES_AL_CREAR: Final[frozenset[str]] = frozenset({"cierre_motivo"})
# Script 43: nombre y cargo de quien firmó el plan (al registrar la suscripción). Solo al actualizar: un plan nuevo
# nace en formulación (regla H1 del 40) y la 3.0 no los manda al crearlo (``Formularios.tsx``).
ACTUALIZAR_PLAN: Final[tuple[str, ...]] = (
    *CREAR_PLAN[:-1],
    "puntaje_cgsc",
    "eval_cgsc_fecha",
    "suscrito_nombre",
    "suscrito_cargo",
    # Script 60: motivo del cierre (la base lo exige al pasar a «cerrado», 60:pm_planes_cierre_guard)
    "cierre_motivo",
)
CREAR_HALLAZGO: Final[tuple[str, ...]] = (
    "plan_id",
    "numero",
    "descripcion",
    "causa",
    "efecto",
    "connotaciones",
    "cuantia",
    "macroproceso",
    "dependencia_id",
    "orden",
)
ACTUALIZAR_HALLAZGO: Final[tuple[str, ...]] = (
    *CREAR_HALLAZGO[:-1],
    "eval_cgsc",
    "eval_cgsc_obs",
    "eval_cgsc_fecha",
    "causa_metodo",
    "causa_raiz",
    "causa_detalle",
)
CREAR_ACCION: Final[tuple[str, ...]] = (
    "plan_id",
    "hallazgo_id",
    "accion",
    "proposito",
    "actividad",
    "meta",
    "unidad_medida",
    "cantidad",
    "fecha_inicio",
    "fecha_fin",
    "dependencia_id",
    "responsable",
    "fuente_verificacion",
    "lugar_verificacion",
    "orden",
)
ACTUALIZAR_ACCION: Final[tuple[str, ...]] = (
    *CREAR_ACCION[:-1],
    "cal_cumplimiento",
    "cal_efectividad",
    "obs_ci",
    "obs_ci_estado",
    "obs_ci_at",
    "daci_verificacion",
    "daci_fecha",
    "daci_observacion",
    "daci_por",
)
# Calificación de seguimiento: ``trg_pm_calificacion_guard`` es ``before update of cal_cumplimiento, cal_efectividad``
# (``20_norma_cgsc_y_memoria.sql:72``) y mira el valor NUEVO, no si cambió (20:63). Si la actualización no trae
# ninguna de las dos, el SQL NO las nombra (como ``update`` de PostgREST en la 3.0) para no disparar la guarda sobre una
# calificación ya guardada (validador B-36 p2).
CALIFICACION: Final[tuple[str, ...]] = ("cal_cumplimiento", "cal_efectividad")
ACTUALIZAR_ACCION_SIN_CALIFICACION: Final[tuple[str, ...]] = tuple(
    c for c in ACTUALIZAR_ACCION if c not in CALIFICACION
)
CREAR_TRASLADO: Final[tuple[str, ...]] = (
    "plan_id",
    "hallazgo_id",
    "tipo",
    "estado",
    "destino",
    "radicado",
    "fecha",
    "observaciones",
)
ACTUALIZAR_TRASLADO: Final[tuple[str, ...]] = CREAR_TRASLADO

COLUMNAS_AL_CREAR: Final[dict[Tipo, tuple[str, ...]]] = {
    "plan": CREAR_PLAN,
    "hall": CREAR_HALLAZGO,
    "acc": CREAR_ACCION,
    "tras": CREAR_TRASLADO,
}
COLUMNAS_AL_ACTUALIZAR: Final[dict[Tipo, tuple[str, ...]]] = {
    "plan": ACTUALIZAR_PLAN,
    "hall": ACTUALIZAR_HALLAZGO,
    "acc": ACTUALIZAR_ACCION,
    "tras": ACTUALIZAR_TRASLADO,
}
# Tipo de cada columna, de la huella (``modelos.COLUMNAS_*``).
TIPOS_DE_COLUMNA: Final[dict[Tipo, dict[str, Columna]]] = {
    "plan": {c.nombre: c for c in COLUMNAS_PLANES},
    "hall": {c.nombre: c for c in COLUMNAS_HALLAZGOS},
    "acc": {c.nombre: c for c in COLUMNAS_ACCIONES},
    "tras": {c.nombre: c for c in COLUMNAS_TRASLADOS},
}


def columnas_al_actualizar(tipo: Tipo, recibidos: Mapping[str, object]) -> tuple[str, ...]:
    """Columnas que nombra el ``update`` (en el orden de los parámetros del SQL). Para la acción, sin las de la
    calificación cuando no llegó ninguna (ver ``CALIFICACION``)."""
    if tipo == "acc" and not any(c in recibidos for c in CALIFICACION):
        return ACTUALIZAR_ACCION_SIN_CALIFICACION
    return COLUMNAS_AL_ACTUALIZAR[tipo]


def valor_para_bd(columna: Columna, valor: object) -> object:
    """Convierte el valor ya validado por la API (JSON) al tipo que la base espera para ese parámetro.

    Fechas ``AAAA-MM-DD`` → ``date``; ``timestamptz`` ISO 8601 con zona → ``datetime``; ``uuid`` → ``UUID``; ``numeric``
    → ``Decimal`` (desde su texto, sin pasar por la representación binaria); ``jsonb`` → texto JSON. Un valor que no se
    puede convertir es un error del usuario (422), no del servidor. ``None`` solo si la columna admite nulos (según la
    huella); si no, 422 con el nombre de la columna (no es una regla de negocio: la base lo rechazaría igual, con un
    texto en inglés)."""
    if valor is None:
        if not columna.nula:
            raise DatosRechazados(MENSAJE_NO_NULO.format(columna=columna.nombre))
        return None
    tipo = columna.tipo
    if tipo == "date":
        try:
            return date.fromisoformat(str(valor))
        except ValueError as exc:
            raise DatosRechazados(MENSAJE_FECHA) from exc
    if tipo == "timestamp with time zone":
        try:
            marca = datetime.fromisoformat(str(valor))
        except ValueError as exc:
            raise DatosRechazados(MENSAJE_FECHA_HORA) from exc
        if marca.tzinfo is None:
            raise DatosRechazados(MENSAJE_FECHA_HORA)
        return marca
    if tipo == "uuid":
        try:
            return UUID(str(valor))
        except ValueError as exc:
            raise DatosRechazados(MENSAJE_IDENTIFICADOR) from exc
    if tipo.startswith("numeric"):
        if isinstance(valor, bool) or not isinstance(valor, int | float):
            raise DatosRechazados(MENSAJE_NUMERO)
        return Decimal(str(valor))
    if tipo == "jsonb":
        return json.dumps(valor, ensure_ascii=False)
    return valor


def valores_para_bd(tipo: Tipo, recibidos: Mapping[str, object]) -> dict[str, object]:
    """Todas las columnas recibidas convertidas con ``valor_para_bd`` según la huella."""
    columnas = TIPOS_DE_COLUMNA[tipo]
    return {nombre: valor_para_bd(columnas[nombre], valor) for nombre, valor in recibidos.items()}


def version_para_bd(tipo: Tipo, version: datetime | None) -> datetime | None:
    """La versión (``updated_at``) con que se abrió el formulario. Solo plan, hallazgo y acción (como la 3.0) y con zona
    horaria (la 3.0 manda la que leyó, que la trae). ``None``: se guarda sin comparar, como hasta ahora."""
    if version is None:
        return None
    if tipo not in TIPOS_CON_VERSION:
        raise DatosRechazados(MENSAJE_SIN_VERSION)
    if version.tzinfo is None:
        raise DatosRechazados(MENSAJE_FECHA_HORA)
    return version


@dataclass(frozen=True, slots=True)
class Cambio:
    """Una escritura: el tipo y los valores YA convertidos para la base (solo las columnas que llegaron). ``version``:
    el ``updated_at`` con que se abrió el formulario (solo plan, hallazgo y acción); si llega, la base actualiza la fila
    solo si sigue con esa versión (ediciones a la vez, PR #254)."""

    tipo: Tipo
    valores: Mapping[str, object]
    version: datetime | None = None


class RepositorioEscrituraPlanes(Protocol):
    async def crear(self, cambio: Cambio) -> str:
        """``insert`` como el usuario; devuelve el id nuevo."""
        ...

    async def actualizar(self, cambio: Cambio, registro_id: str) -> Resultado:
        """``update`` de SOLO las columnas recibidas, como el usuario; con ``cambio.version``, solo si la fila sigue con
        esa versión (si otra persona la cambió: «conflicto»)."""
        ...

    async def eliminar(self, tipo: TipoBorrable, registro_id: str) -> Resultado:
        """``delete`` como el usuario."""
        ...

    async def eliminar_plan(self, plan_id: str) -> Resultado:
        """RPC ``pm_eliminar_plan`` (``19_planes_calificacion_cgsc.sql:151-166``) si el usuario ve el plan."""
        ...

    async def eliminar_con_motivo(self, tipo: TipoConMotivo, registro_id: str, motivo: str) -> Resultado:
        """Script 60: RPC ``pm_eliminar_con_motivo`` si el usuario ve el registro."""
        ...
