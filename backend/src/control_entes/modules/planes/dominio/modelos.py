"""Tipos y reglas del módulo ``planes``, parte 1 de B-36: LECTURA (sin web ni base).

Qué entrega la 3.0 hoy (``frontend/src/datos/supabase/index.ts:564-628``, ``datos()``): ``select('*')`` de
``pm_planes``, ``pm_hallazgos``, ``pm_acciones``, ``pm_avances``, ``pm_traslados``, ``pm_prorrogas``,
``pm_informes_avance`` y ``archivo_documentos``, cada tabla en el orden de ``todo(tabla, orden)`` (columna de orden
y luego ``id``). Las pantallas usan columnas que NO están en las interfaces de ``frontend/src/dominio/planes.ts``
(``ente_id`` y ``plan_origen_id`` del plan, ``planes-norma.ts:247`` y :263; ``fecha_vencimiento_anterior`` de la
prórroga, ``planes-norma.ts:206``), así que aquí salen TODAS las columnas de cada tabla, como ``select *``.

Las columnas, su tipo y si admiten nulos son COPIA de ``supabase/huella_esquema.json`` (el esquema de los scripts 01 a
47). ``tests/contrato/test_contratos_planes.py`` falla si dejan de coincidir con la huella, con el SQL del repositorio o
con los modelos de la API.

Cómo se convierte cada tipo a JSON (``valor_json``), igual que PostgREST a la 3.0: ``uuid`` → texto; ``date`` →
``AAAA-MM-DD``; ``timestamptz`` → ISO 8601 con zona (como ``modules/auditoria``); ``numeric`` → número (la 3.0 lo
recibe como número de JavaScript, con la misma precisión de ``float``); ``jsonb`` → el objeto; ``text[]`` → lista.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Final, Protocol
from uuid import UUID

# Texto propio del backend (la 3.0 no tiene una pantalla «ver un plan» que pida un id: abre el plan de la lista).
MENSAJE_PLAN_NO_EXISTE: Final = "El plan no existe"

TIPOS_CONOCIDOS: Final = frozenset(
    {
        "uuid",
        "text",
        "date",
        "timestamp with time zone",
        "numeric(14,2)",
        "numeric(18,2)",
        "numeric(6,2)",
        "bigint",
        "integer",
        "smallint",
        "jsonb",
        "text[]",
    }
)

Fila = dict[str, Any]


@dataclass(frozen=True, slots=True)
class Columna:
    """Una columna de la tabla: nombre, tipo como lo escribe la huella y si admite nulos."""

    nombre: str
    tipo: str
    nula: bool


def marca_como_postgresql(valor: datetime) -> str:
    """``timestamptz`` en el texto que PostgreSQL pone en JSON (y PostgREST entrega a la 3.0): ISO 8601 con zona y los
    microsegundos SIN ceros a la derecha (``…55.16004+00:00``, no ``…55.160040+00:00``; sin fracción si son 0).
    ``datetime.isoformat`` siempre escribe 6 cifras: la prueba de integración lo detectó comparando con ``to_jsonb``."""
    texto = valor.isoformat()
    if not valor.microsecond:
        return texto
    fecha_hora, punto, resto = texto.partition(".")
    fraccion, zona = resto[:6], resto[6:]
    return fecha_hora + punto + fraccion.rstrip("0") + zona


def valor_json(columna: Columna, valor: object) -> Any:
    """Convierte el valor que entrega la base al JSON que la 3.0 recibe de PostgREST. Un tipo o un valor inesperado es
    un error del esquema (no del usuario): se lanza ``ValueError`` y la petición responde 500 sin inventar datos."""
    if columna.tipo not in TIPOS_CONOCIDOS:
        raise ValueError(f"tipo desconocido en {columna.nombre}: {columna.tipo}")
    if valor is None:
        if not columna.nula:
            raise ValueError(f"{columna.nombre} no admite nulos y llegó nulo")
        return None
    tipo = columna.tipo
    if tipo == "uuid":
        if isinstance(valor, UUID):
            return str(valor)
        return str(UUID(str(valor)))
    if tipo == "text":
        if not isinstance(valor, str):
            raise ValueError(f"{columna.nombre}: se esperaba texto")
        return valor
    if tipo == "date":
        if isinstance(valor, datetime) or not isinstance(valor, date):
            raise ValueError(f"{columna.nombre}: se esperaba una fecha")
        return valor.isoformat()
    if tipo == "timestamp with time zone":
        if not isinstance(valor, datetime) or valor.tzinfo is None:
            raise ValueError(f"{columna.nombre}: se esperaba una fecha y hora con zona")
        return marca_como_postgresql(valor)
    if tipo.startswith("numeric"):
        if isinstance(valor, bool) or not isinstance(valor, Decimal | int | float):
            raise ValueError(f"{columna.nombre}: se esperaba un número")
        return float(valor)
    if tipo in ("bigint", "integer", "smallint"):
        if isinstance(valor, bool) or not isinstance(valor, int):
            raise ValueError(f"{columna.nombre}: se esperaba un entero")
        return valor
    if tipo == "jsonb":
        # asyncpg sin conversor configurado entrega jsonb como texto (igual que en modules/historico)
        return json.loads(valor) if isinstance(valor, str) else valor
    # text[]
    if not isinstance(valor, list | tuple) or not all(isinstance(x, str | None) for x in valor):
        raise ValueError(f"{columna.nombre}: se esperaba una lista de textos")
    return list(valor)


def fila_json(columnas: tuple[Columna, ...], registro: Any) -> Fila:
    """Una fila de la base (``registro[nombre]``) con todas sus columnas convertidas por ``valor_json``."""
    return {c.nombre: valor_json(c, registro[c.nombre]) for c in columnas}


COLUMNAS_PLANES: Final[tuple[Columna, ...]] = (
    Columna("contraloria", "text", False),
    Columna("created_at", "timestamp with time zone", False),
    Columna("created_by", "uuid", True),
    Columna("direccion_tecnica", "text", False),
    Columna("ejercicio", "text", False),
    Columna("ente_id", "bigint", True),
    Columna("entidad", "text", False),
    Columna("estado", "text", False),
    Columna("eval_cgsc_fecha", "date", True),
    Columna("fecha_informe", "date", True),
    Columna("fecha_radicacion_informe", "date", True),
    Columna("fecha_suscripcion", "date", False),
    Columna("formato", "text", False),
    Columna("id", "uuid", False),
    Columna("modalidad", "text", False),
    Columna("nit", "text", False),
    Columna("numero_informe", "text", False),
    Columna("observaciones", "text", False),
    Columna("ordenador_gasto", "text", False),
    Columna("periodo_auditado", "text", False),
    Columna("plan_firmado_doc_id", "uuid", True),
    Columna("plan_origen_id", "uuid", True),
    Columna("puntaje_cgsc", "numeric(6,2)", True),
    Columna("radicado_orfeo", "text", False),
    Columna("representante_legal", "text", False),
    Columna("requerimiento_id", "uuid", True),
    Columna("resolucion", "text", False),
    Columna("suscripcion_registrada_at", "timestamp with time zone", True),
    Columna("suscripcion_registrada_uid", "uuid", True),
    Columna("suscrito_cargo", "text", False),
    Columna("suscrito_nombre", "text", False),
    Columna("tipo_ejercicio", "text", False),
    Columna("updated_at", "timestamp with time zone", False),
    Columna("vigencia_pvcft", "text", False),
)
COLUMNAS_HALLAZGOS: Final[tuple[Columna, ...]] = (
    Columna("causa", "text", False),
    Columna("causa_detalle", "jsonb", False),
    Columna("causa_documento", "text", False),
    Columna("causa_metodo", "text", False),
    Columna("causa_raiz", "text", False),
    Columna("connotaciones", "text[]", False),
    Columna("created_at", "timestamp with time zone", False),
    Columna("cuantia", "numeric(18,2)", True),
    Columna("dependencia_id", "bigint", True),
    Columna("dependencia_texto", "text", False),
    Columna("descripcion", "text", False),
    Columna("efecto", "text", False),
    Columna("eval_cgsc", "text", False),
    Columna("eval_cgsc_fecha", "date", True),
    Columna("eval_cgsc_obs", "text", False),
    Columna("formulacion_enviado_at", "timestamp with time zone", True),
    Columna("formulacion_enviado_por", "text", False),
    Columna("formulacion_enviado_uid", "uuid", True),
    Columna("formulacion_estado", "text", False),
    Columna("formulacion_obs", "text", False),
    Columna("formulacion_revisado_at", "timestamp with time zone", True),
    Columna("formulacion_revisado_por", "text", False),
    Columna("id", "uuid", False),
    Columna("macroproceso", "text", False),
    Columna("numero", "text", False),
    Columna("orden", "integer", False),
    Columna("plan_id", "uuid", False),
    Columna("sia_cargado_at", "date", True),
    Columna("updated_at", "timestamp with time zone", False),
)
COLUMNAS_ACCIONES: Final[tuple[Columna, ...]] = (
    Columna("accion", "text", False),
    Columna("actividad", "text", False),
    Columna("avance", "numeric(14,2)", False),
    Columna("cal_cumplimiento", "smallint", True),
    Columna("cal_efectividad", "smallint", True),
    Columna("cantidad", "numeric(14,2)", False),
    Columna("created_at", "timestamp with time zone", False),
    Columna("daci_fecha", "date", True),
    Columna("daci_observacion", "text", False),
    Columna("daci_por", "text", False),
    Columna("daci_verificacion", "text", True),
    Columna("dependencia_id", "bigint", True),
    Columna("fecha_corte", "date", True),
    Columna("fecha_fin", "date", False),
    Columna("fecha_fin_original", "date", True),
    Columna("fecha_inicio", "date", False),
    Columna("fuente_verificacion", "text", False),
    Columna("hallazgo_id", "uuid", False),
    Columna("id", "uuid", False),
    Columna("lugar_verificacion", "text", False),
    Columna("meta", "text", False),
    Columna("obs_ci", "text", False),
    Columna("obs_ci_at", "timestamp with time zone", True),
    Columna("obs_ci_estado", "text", False),
    Columna("orden", "integer", False),
    Columna("plan_id", "uuid", False),
    Columna("proposito", "text", False),
    Columna("responsable", "text", False),
    Columna("unidad_medida", "text", False),
    Columna("updated_at", "timestamp with time zone", False),
)
COLUMNAS_AVANCES: Final[tuple[Columna, ...]] = (
    Columna("accion_id", "uuid", False),
    Columna("cantidad", "numeric(14,2)", False),
    Columna("created_at", "timestamp with time zone", False),
    Columna("dependencia_id", "bigint", True),
    Columna("descripcion", "text", False),
    Columna("estado", "text", False),
    Columna("fecha_corte", "date", False),
    Columna("id", "uuid", False),
    Columna("observacion", "text", False),
    Columna("plan_id", "uuid", False),
    Columna("radicado_orfeo", "text", False),
    Columna("reportado_email", "text", False),
    Columna("reportado_por", "uuid", True),
    Columna("revisado_at", "timestamp with time zone", True),
    Columna("revisado_email", "text", False),
    Columna("revisado_por", "uuid", True),
    Columna("soporte_hash", "text", True),
    Columna("soporte_path", "text", True),
)
COLUMNAS_TRASLADOS: Final[tuple[Columna, ...]] = (
    Columna("created_at", "timestamp with time zone", False),
    Columna("created_by", "uuid", True),
    Columna("destino", "text", False),
    Columna("estado", "text", False),
    Columna("fecha", "date", True),
    Columna("hallazgo_id", "uuid", False),
    Columna("id", "uuid", False),
    Columna("observaciones", "text", False),
    Columna("plan_id", "uuid", False),
    Columna("radicado", "text", False),
    Columna("tipo", "text", False),
    Columna("updated_at", "timestamp with time zone", False),
)
COLUMNAS_PRORROGAS: Final[tuple[Columna, ...]] = (
    Columna("accion_id", "uuid", True),
    Columna("corte", "date", True),
    Columna("created_at", "timestamp with time zone", False),
    Columna("created_by", "uuid", True),
    Columna("estado", "text", False),
    Columna("fecha_nueva", "date", False),
    Columna("fecha_respuesta", "date", True),
    Columna("fecha_solicitud", "date", False),
    Columna("fecha_vencimiento_anterior", "date", False),
    Columna("id", "uuid", False),
    Columna("observaciones", "text", False),
    Columna("plan_id", "uuid", False),
    Columna("radicado_respuesta", "text", False),
    Columna("radicado_solicitud", "text", False),
    Columna("tipo", "text", False),
    Columna("updated_at", "timestamp with time zone", False),
)
COLUMNAS_INFORMES: Final[tuple[Columna, ...]] = (
    Columna("corte", "date", False),
    Columna("created_at", "timestamp with time zone", False),
    Columna("created_by", "uuid", True),
    Columna("documento_id", "uuid", True),
    Columna("fecha_envio", "date", False),
    Columna("id", "uuid", False),
    Columna("observaciones", "text", False),
    Columna("plan_id", "uuid", False),
    Columna("radicado_orfeo", "text", False),
)
COLUMNAS_DOCUMENTOS: Final[tuple[Columna, ...]] = (
    Columna("created_at", "timestamp with time zone", False),
    Columna("eliminado_at", "timestamp with time zone", True),
    Columna("eliminado_por", "uuid", True),
    Columna("id", "uuid", False),
    Columna("mime", "text", False),
    Columna("nombre", "text", False),
    Columna("observaciones", "text", False),
    Columna("path", "text", False),
    Columna("plan_id", "uuid", True),
    Columna("radicado_orfeo", "text", False),
    Columna("requerimiento_id", "uuid", True),
    Columna("sha256", "text", False),
    Columna("subido_email", "text", False),
    Columna("subido_por", "uuid", True),
    Columna("tamano", "bigint", False),
    Columna("tipo", "text", False),
)


@dataclass(frozen=True, slots=True)
class Tabla:
    """Una tabla de los planes: su nombre en ``public``, sus columnas y el orden de la 3.0 (``todo(tabla, orden)``,
    ``frontend/src/datos/supabase/index.ts:584-606``; siempre seguido de ``id``)."""

    nombre: str
    columnas: tuple[Columna, ...]
    orden: str


PLANES: Final = Tabla("pm_planes", COLUMNAS_PLANES, "fecha_suscripcion")
HALLAZGOS: Final = Tabla("pm_hallazgos", COLUMNAS_HALLAZGOS, "orden")
ACCIONES: Final = Tabla("pm_acciones", COLUMNAS_ACCIONES, "orden")
AVANCES: Final = Tabla("pm_avances", COLUMNAS_AVANCES, "created_at")
TRASLADOS: Final = Tabla("pm_traslados", COLUMNAS_TRASLADOS, "created_at")
PRORROGAS: Final = Tabla("pm_prorrogas", COLUMNAS_PRORROGAS, "created_at")
INFORMES: Final = Tabla("pm_informes_avance", COLUMNAS_INFORMES, "created_at")
DOCUMENTOS: Final = Tabla("archivo_documentos", COLUMNAS_DOCUMENTOS, "created_at")
TABLAS: Final[tuple[Tabla, ...]] = (PLANES, HALLAZGOS, ACCIONES, AVANCES, TRASLADOS, PRORROGAS, INFORMES, DOCUMENTOS)


@dataclass(frozen=True, slots=True)
class Relacionados:
    """Lo que cuelga de los planes, cada lista ya recortada por la RLS de la base y en el orden de la 3.0."""

    hallazgos: list[Fila]
    acciones: list[Fila]
    avances: list[Fila]
    traslados: list[Fila]
    prorrogas: list[Fila]
    informes: list[Fila]
    documentos: list[Fila]


@dataclass(frozen=True, slots=True)
class DatosPlanes:
    """``DatosPlanes`` de la 3.0 (``frontend/src/dominio/planes.ts:167-185``): todo lo que el usuario puede ver."""

    planes: list[Fila]
    relacionados: Relacionados


@dataclass(frozen=True, slots=True)
class PlanDetalle:
    """Un plan con lo suyo (solo lo que la RLS deja ver al usuario)."""

    plan: Fila
    relacionados: Relacionados


class RepositorioPlanes(Protocol):
    async def datos(self) -> DatosPlanes:
        """Todas las tablas en UNA transacción de solo lectura, como el usuario."""
        ...

    async def planes(self) -> list[Fila]: ...

    async def detalle(self, plan_id: str) -> PlanDetalle | None:
        """``None`` si el plan no existe o la RLS no lo deja ver (``pm_planes_read``, 28:196-203)."""
        ...
