"""B-36, parte 1 (lectura de ``planes``) sin base: conversión de cada tipo al JSON de PostgREST, casos de uso con un
repositorio falso y PARIDAD con la 3.0 en lo que la lectura repite de ella: qué tablas lee y en qué orden
(``todo(tabla, orden)`` de ``frontend/src/datos/supabase/index.ts:566-606``).

No hay generador ``.mjs`` como en B-35: la lectura no repite ninguna función pura de la 3.0 (la 3.0 solo hace
``select('*')`` y ordena); la paridad se comprueba leyendo el TypeScript del repositorio.
"""

from __future__ import annotations

import asyncio
import json
import re
from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest

from control_entes.modules.planes.aplicacion import casos
from control_entes.modules.planes.dominio.modelos import (
    MENSAJE_PLAN_NO_EXISTE,
    PLANES,
    TABLAS,
    Columna,
    DatosPlanes,
    Fila,
    PlanDetalle,
    Relacionados,
    fila_json,
    valor_json,
)
from control_entes.modules.planes.infraestructura import repositorio_bd
from control_entes.shared.errores import NoEncontrado
from tests.conftest import RAIZ_REPOSITORIO

SUPABASE_3_0 = RAIZ_REPOSITORIO / "frontend" / "src" / "datos" / "supabase" / "index.ts"


# --- Paridad: tablas y orden de datos() de la 3.0 ----------------------------------------------------------------


def _lecturas_de_la_3_0() -> dict[str, str]:
    """``{tabla: orden}`` de cada ``todo<...>('tabla', 'orden')`` dentro de ``planes.datos()``."""
    texto = SUPABASE_3_0.read_text(encoding="utf-8")
    inicio = texto.index("    planes: {\n      async datos() {")
    fin = texto.index("      async guardar(tipo, o, id) {", inicio)
    lecturas = dict(re.findall(r"todo<\w+>\('(\w+)', '(\w+)'\)", texto[inicio:fin]))
    assert lecturas, "no se encontraron las lecturas todo(...) de la 3.0"
    return lecturas


def test_la_3_0_ordena_cada_lectura_por_su_columna_y_luego_por_id() -> None:
    texto = SUPABASE_3_0.read_text(encoding="utf-8")
    assert ".order(orden as 'id')\n              .order('id')" in texto
    assert ".select('*')" in texto[texto.index("    planes: {") : texto.index("      async guardar(tipo, o, id) {")]


def test_se_leen_las_mismas_tablas_y_con_el_mismo_orden_que_la_3_0() -> None:
    assert {t.nombre: t.orden for t in TABLAS} == _lecturas_de_la_3_0()


@pytest.mark.parametrize("tabla", TABLAS, ids=lambda t: t.nombre)
def test_el_sql_de_cada_tabla_trae_todas_sus_columnas_y_el_orden_de_la_3_0(tabla: Any) -> None:
    consultas = [
        v
        for k, v in vars(repositorio_bd).items()
        if k.startswith("_SQL_") and isinstance(v, str) and f"from public.{tabla.nombre} " in v
    ]
    assert len(consultas) == 2  # todas las filas visibles y las de un plan
    for sql in consultas:
        seleccion = re.fullmatch(r"select (.*?) from public\.(\w+) (\w) (where .*? )?order by (.*)", sql)
        assert seleccion, sql
        alias = seleccion.group(3)
        columnas = [c.strip() for c in seleccion.group(1).split(",")]
        assert columnas == [f"{alias}.{c.nombre}" for c in tabla.columnas]
        assert seleccion.group(5) == f"{alias}.{tabla.orden}, {alias}.id"
        donde = seleccion.group(4)
        assert donde in (None, f"where {alias}.plan_id = $1 ", f"where {alias}.id = $1 ")
        if donde == f"where {alias}.id = $1 ":
            assert tabla is PLANES


# --- Conversión de cada tipo, como PostgREST ---------------------------------------------------------------------


def _col(tipo: str, nula: bool = True) -> Columna:
    return Columna("c", tipo, nula)


@pytest.mark.parametrize(
    ("tipo", "valor", "esperado"),
    [
        ("uuid", UUID("00000000-0000-4000-8000-0000000000b1"), "00000000-0000-4000-8000-0000000000b1"),
        ("text", "PRUEBA · ñ", "PRUEBA · ñ"),
        ("date", date(2026, 1, 15), "2026-01-15"),
        (
            "timestamp with time zone",
            datetime(2026, 12, 7, 4, 7, 59, 123456, tzinfo=UTC),
            "2026-12-07T04:07:59.123456+00:00",
        ),
        ("timestamp with time zone", datetime(2026, 12, 7, 4, 7, 59, tzinfo=UTC), "2026-12-07T04:07:59+00:00"),
        # PostgreSQL (to_jsonb, lo que entrega PostgREST) quita los ceros de la derecha de los microsegundos
        (
            "timestamp with time zone",
            datetime(2026, 12, 8, 0, 8, 55, 160040, tzinfo=UTC),
            "2026-12-08T00:08:55.16004+00:00",
        ),
        ("timestamp with time zone", datetime(2026, 1, 1, 0, 0, 0, 100000, tzinfo=UTC), "2026-01-01T00:00:00.1+00:00"),
        ("numeric(14,2)", Decimal("10.00"), 10.0),
        ("numeric(18,2)", Decimal("1234567.50"), 1234567.5),
        ("numeric(6,2)", Decimal("87.35"), 87.35),
        ("bigint", 9_007_199_254_740_993, 9_007_199_254_740_993),
        ("integer", 3, 3),
        ("smallint", 2, 2),
        ("jsonb", '{"metodo": "5 porqués", "pasos": [1, 2]}', {"metodo": "5 porqués", "pasos": [1, 2]}),
        ("jsonb", "null", None),
        ("text[]", ["fiscal", "disciplinaria"], ["fiscal", "disciplinaria"]),
        ("text[]", [], []),
    ],
)
def test_cada_tipo_se_convierte_como_postgrest(tipo: str, valor: object, esperado: object) -> None:
    resultado = valor_json(_col(tipo), valor)
    assert resultado == esperado
    assert json.loads(json.dumps(resultado)) == esperado  # se puede mandar tal cual en JSON


def test_numeric_sale_como_numero_y_no_como_texto() -> None:
    # Pydantic mandaría un Decimal como texto «10.00»; la 3.0 recibe un número de PostgREST.
    assert isinstance(valor_json(_col("numeric(14,2)"), Decimal("10.00")), float)


def test_la_hora_conserva_la_zona_que_entrega_la_base() -> None:
    hora = datetime(2026, 12, 6, 23, 0, tzinfo=timezone(timedelta(hours=-5)))
    assert valor_json(_col("timestamp with time zone"), hora) == "2026-12-06T23:00:00-05:00"


@pytest.mark.parametrize(
    ("tipo", "valor"),
    [
        ("text", 5),
        ("date", datetime(2026, 1, 1, tzinfo=UTC)),  # un timestamp no es una fecha
        ("date", "2026-01-01"),
        ("timestamp with time zone", datetime(2026, 1, 1)),  # sin zona
        ("numeric(14,2)", "10.00"),
        ("numeric(14,2)", True),
        ("integer", True),
        ("integer", 1.5),
        ("text[]", "fiscal"),
        ("text[]", [1, 2]),
        ("uuid", "no-es-un-uuid"),
        ("varchar", "x"),  # tipo que la huella no tiene
    ],
)
def test_un_valor_o_tipo_inesperado_es_un_error_del_esquema(tipo: str, valor: object) -> None:
    with pytest.raises(ValueError, match=r"c|varchar"):
        valor_json(_col(tipo), valor)


def test_un_nulo_en_una_columna_que_no_lo_admite_es_un_error() -> None:
    with pytest.raises(ValueError, match="no admite nulos"):
        valor_json(_col("text", nula=False), None)
    assert valor_json(_col("text", nula=True), None) is None


def test_fila_json_convierte_todas_las_columnas_del_plan() -> None:
    registro: dict[str, Any] = {c.nombre: None for c in PLANES.columnas}
    for c in PLANES.columnas:
        if not c.nula:
            registro[c.nombre] = {
                "text": "x",
                "uuid": UUID(int=1),
                "date": date(2026, 1, 15),
                "timestamp with time zone": datetime(2026, 1, 15, tzinfo=UTC),
            }[c.tipo]
    fila = fila_json(PLANES.columnas, registro)
    assert list(fila) == [c.nombre for c in PLANES.columnas]
    assert fila["id"] == "00000000-0000-0000-0000-000000000001"
    assert fila["fecha_suscripcion"] == "2026-01-15"
    assert fila["puntaje_cgsc"] is None


# --- Casos de uso con un repositorio falso ------------------------------------------------------------------------

_VACIO = Relacionados([], [], [], [], [], [], [])


class RepoFalso:
    def __init__(self, detalle: PlanDetalle | None = None) -> None:
        self._detalle = detalle
        self.pedidos: list[str] = []

    async def datos(self) -> DatosPlanes:
        return DatosPlanes(planes=[{"id": "p"}], relacionados=_VACIO)

    async def planes(self) -> list[Fila]:
        return [{"id": "p"}]

    async def detalle(self, plan_id: str) -> PlanDetalle | None:
        self.pedidos.append(plan_id)
        return self._detalle


def test_detalle_de_un_plan_que_no_se_ve_es_404_con_texto_propio() -> None:
    repo = RepoFalso()
    with pytest.raises(NoEncontrado, match=MENSAJE_PLAN_NO_EXISTE):
        asyncio.run(casos.detalle(repo, "00000000-0000-4000-8000-0000000000b1"))
    assert repo.pedidos == ["00000000-0000-4000-8000-0000000000b1"]


def test_detalle_datos_y_planes_devuelven_lo_del_repositorio() -> None:
    detalle = PlanDetalle(plan={"id": "p"}, relacionados=_VACIO)
    repo = RepoFalso(detalle)
    assert asyncio.run(casos.detalle(repo, "p")) is detalle
    assert asyncio.run(casos.datos(repo)).planes == [{"id": "p"}]
    assert asyncio.run(casos.planes(repo)) == [{"id": "p"}]


# --- El repositorio: qué consultas manda cada operación (sin base; validación de B-36 parte 1) -----------------------
# El detalle de UN plan solo puede pedir lo de ESE plan: si usara las consultas de «todo lo visible» (por ejemplo
# ``_relacionados_todos``), el plan A traería los hallazgos del plan B. Antes solo lo atrapaba la prueba de integración.

_UN_VALOR_POR_TIPO: dict[str, object] = {
    "uuid": UUID("00000000-0000-4000-8000-0000000000b1"),
    "text": "x",
    "date": date(2026, 1, 15),
    "timestamp with time zone": datetime(2026, 1, 15, 12, 0, tzinfo=UTC),
    "numeric(14,2)": Decimal("1.50"),
    "numeric(18,2)": Decimal("1.50"),
    "numeric(6,2)": Decimal("1.50"),
    "bigint": 1,
    "integer": 1,
    "smallint": 1,
    "jsonb": "{}",
    "text[]": ["a"],
}


class _ConexionGrabadora:
    """Hace de ``ConexionUsuario``: anota cada consulta y sus parámetros; el plan existe y lo demás sale vacío."""

    def __init__(self) -> None:
        self.consultas: list[tuple[str, tuple[object, ...]]] = []

    async def fetch(self, consulta: str, *parametros: object) -> list[dict[str, object]]:
        self.consultas.append((consulta, parametros))
        return []

    async def fetchrow(self, consulta: str, *parametros: object) -> dict[str, object] | None:
        self.consultas.append((consulta, parametros))
        return {c.nombre: _UN_VALOR_POR_TIPO[c.tipo] for c in PLANES.columnas}


class _TransaccionesGrabadoras:
    """Hace de ``TransaccionesDeUsuario``: anota con qué opciones se abre cada transacción."""

    def __init__(self) -> None:
        self.conexion = _ConexionGrabadora()
        self.aperturas: list[bool] = []

    def abrir(self, *, solo_lectura: bool = False) -> Any:
        self.aperturas.append(solo_lectura)
        conexion = self.conexion

        class _Contexto:
            async def __aenter__(self) -> _ConexionGrabadora:
                return conexion

            async def __aexit__(self, *_: object) -> None:
                return None

        return _Contexto()


def _repositorio() -> tuple[repositorio_bd.RepositorioPlanesBd, _TransaccionesGrabadoras]:
    transacciones = _TransaccionesGrabadoras()
    return repositorio_bd.RepositorioPlanesBd(transacciones), transacciones  # type: ignore[arg-type]


def test_el_detalle_de_un_plan_solo_pide_lo_de_ese_plan() -> None:
    repo, transacciones = _repositorio()
    plan = "00000000-0000-4000-8000-0000000000b1"
    asyncio.run(repo.detalle(plan))
    consultas = transacciones.conexion.consultas
    assert len(consultas) == 1 + 7  # el plan y las 7 tablas que cuelgan de él
    assert all(parametros == (UUID(plan),) for _, parametros in consultas)
    assert re.search(r"where p\.id = \$1 ", consultas[0][0])
    for sql, _ in consultas[1:]:
        assert re.search(r"where \w\.plan_id = \$1 ", sql), sql
    assert transacciones.aperturas == [True]


def test_datos_y_planes_leen_todo_lo_visible_sin_parametros() -> None:
    repo, transacciones = _repositorio()
    asyncio.run(repo.datos())
    asyncio.run(repo.planes())
    consultas = transacciones.conexion.consultas
    assert len(consultas) == len(TABLAS) + 1  # datos(): las 8 tablas; planes(): solo la de planes
    assert all(parametros == () for _, parametros in consultas)
    assert not any(" where " in sql for sql, _ in consultas)
    assert transacciones.aperturas == [True, True]  # SIEMPRE transacción de solo lectura, como el usuario
