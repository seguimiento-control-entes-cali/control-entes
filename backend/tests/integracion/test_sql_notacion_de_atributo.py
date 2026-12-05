"""B-22c, ronda 3 (N2) y ronda 4: la notación de atributo llama a funciones SIN paréntesis.

En PostgreSQL ``x.nombre`` equivale a ``nombre(x)`` cuando ``x`` no tiene una columna con ese nombre, y vale para
CUALQUIER función de un solo argumento, de cualquier tipo: ``t.row_to_json``, ``(expr).ts_stat``, ``$1.ts_stat``,
``(array[t])[1].to_json``, ``(0::oid).lo_create``, ``x.ts_stat`` con ``x`` el alias de ``unnest(...)``. La lista blanca
de funciones (regla 3 de ``core/sql_permitido.py``) mira las llamadas con paréntesis, así que esas formas la esquivaban:
``ts_stat(text)`` ejecuta el SQL que recibe y el validador hizo que un usuario «enlace» se pasara por admin y
confirmara un UPDATE sin que la verificación final lo notara (``.validacion/ronda3_validador_2.py``, B1).

La ronda 3 lo cerró con una lista negra de 17 funciones de una fila y se rompió el mismo día. La ronda 4 lo cierra con
dos reglas por LISTA BLANCA (regla 7): un ``.`` solo va tras una palabra (nunca tras ``)``, ``]``, un parámetro, una
cadena o un número) y lo que sigue al punto debe ser una columna conocida del esquema
(``core/esquema_conocido.py``) o, con ``public.``, una tabla o vista conocida.

Estas pruebas, contra PostgreSQL con el esquema del repositorio:

1. toman TODAS las funciones de un argumento obligatorio, de cualquier tipo y de cualquier esquema (``pg_catalog``,
   ``public``, ``information_schema``...; funciones, agregados y de ventana), y comprueban que cada una se rechaza en
   cada forma de notación de atributo (sobre una expresión, un parámetro, un alias, con esquema, con espacios,
   comentarios y mayúsculas);
2. comprueban que, con la revisión de SQL en ejecución encendida, ninguna de esas formas llega a la base;
3. demuestran que el riesgo era real: SIN la revisión, la base ejecuta ``ts_stat``, crea un objeto grande, etc.

Por verificar: los esquemas de extensiones de Supabase (``extensions``...), el ``search_path`` de los roles y la versión
de PostgreSQL de producción; aquí solo se revisa la base de prueba (PostgreSQL 17.12 con ``supabase_simulado.sql``).

Lo que la regla 7 SÍ depende de las funciones que existan: deja pasar ``alias.nombre`` cuando ``nombre`` es una columna
conocida, y si un alias escalar (``unnest(...) t``) no tiene esa columna y existe una función de un argumento con ese
nombre, PostgreSQL la llama. Hoy solo coinciden ``path`` y ``sha256`` (inmutables), pero una extensión de Supabase puede
traer más (por verificar, no hay ninguna instalada aquí: pgTAP traería ``ok(...)`` e ``is(...)`` y ``ok`` es una
columna conocida). Esa coincidencia en producción está POR VERIFICAR (P-20 en
``docs/backend/PREGUNTAS_ABIERTAS.md``); aquí la vigila ``tests/integracion/test_esquema_conocido_en_bd.py`` solo en la
base de prueba.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import asyncpg
import pytest

from control_entes.core import contexto_bd
from control_entes.core.contexto_bd import SqlNoPermitido, contexto_de_usuario
from control_entes.core.esquema_conocido import COLUMNAS_CONOCIDAS, RELACIONES
from control_entes.core.sesion import Sesion
from control_entes.core.sql_permitido import COLUMNAS_ADICIONALES, revisar_sql
from tests.integracion.preparar_bd import BaseDePrueba, Cuenta

pytestmark = pytest.mark.anyio

# Toda función (también agregados y de ventana, de cualquier esquema) que se pueda llamar con UN solo argumento.
CONSULTA_DE_FUNCIONES_DE_UN_ARGUMENTO = """
select distinct p.proname::text as nombre
  from pg_catalog.pg_proc p
 where p.pronargs >= 1
   and p.pronargs - p.pronargdefaults <= 1
   and p.prokind in ('f', 'a', 'w')
 order by 1
"""

# Formas que NUNCA se admiten, sea cual sea el nombre (el punto va tras una expresión, un parámetro, un número...).
FORMAS_SIEMPRE_RECHAZADAS = (
    "select (t).{n} from (select 1 as a) t",
    "select ( t ) . {n} from (select 1 as a) t",
    "select $1.{n}",
    "select ($1::text).{n}",
    "select (array[t])[1].{n} from (select 1 as a) t",
    "select ('x').{n}",
    "select 'x'.{n}",
    "select 1 .{n}",
    "select (0::oid).{n}",
    "select ('a' || 'b').{n}",
    "select (select 1).{n}",
    "select ($1::text)/**/./**/{n}",
    "select ($1::text) -- x\n.{n}",
    "SELECT ($1::TEXT).{N}",
)
# Formas con un alias (``alias.nombre``): se admiten SOLO si el nombre es una columna conocida.
FORMAS_CON_ALIAS = (
    "select t.{n} from (select 1 as a) t",
    "select t . {n} from public.entes t",
    "select x.{n} from unnest(array[$1::text]) x",
    "SELECT T./* c */{N} FROM (SELECT 1 AS a) T",
    "select e.id.{n} from public.entes e",  # tras un nombre de columna: lo único válido sería una columna
)
# Con esquema, tres partes (``public.t.nombre``): igual que con alias, solo se admite una columna conocida
FORMAS_CON_ESQUEMA = (
    "select public.t.{n} from (select 1 as a) t",
    "select public.entes.{n} from public.entes",
)


def sesion_de(cuenta: Cuenta, aal: str = "aal1") -> Sesion:
    return Sesion(
        sub=cuenta.id,
        aal=aal,  # type: ignore[arg-type]
        vence=datetime.now(UTC) + timedelta(hours=1),
        claims={"sub": cuenta.id, "aal": aal},
    )


@pytest.fixture
def revision_encendida(monkeypatch: pytest.MonkeyPatch) -> None:
    """Deja la revisión como en producción (la fixture automática de ``conftest.py`` la apagaba)."""
    monkeypatch.setattr(contexto_bd, "_REVISAR_SQL_POR_DEFECTO", True)


async def _nombres_de_funciones(conexion: asyncpg.Connection[asyncpg.Record]) -> list[str]:
    filas = await conexion.fetch(CONSULTA_DE_FUNCIONES_DE_UN_ARGUMENTO)
    return [r["nombre"] for r in filas]


def _admitidos_tras_un_punto() -> frozenset[str]:
    return COLUMNAS_CONOCIDAS | COLUMNAS_ADICIONALES


def _forma(plantilla: str, nombre: str) -> str:
    return plantilla.replace("{n}", nombre).replace("{N}", nombre.upper())


async def test_hay_muchas_funciones_de_un_argumento_para_probar(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    nombres = await _nombres_de_funciones(conexion_admin)
    assert len(nombres) > 500, "la consulta no encontró lo esperado: la prueba estaría vacía"
    assert {"ts_stat", "lo_create", "nextval", "current_setting", "row_to_json", "to_json", "lower"} <= set(nombres)


async def test_cada_funcion_de_un_argumento_se_rechaza_en_cada_forma_de_notacion_de_atributo(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Todas las funciones de un argumento obligatorio, de cualquier tipo, en todas las formas."""
    admitidos = _admitidos_tras_un_punto()
    fallas: list[str] = []
    for nombre in await _nombres_de_funciones(conexion_admin):
        formas = [_forma(f, nombre) for f in FORMAS_SIEMPRE_RECHAZADAS]
        if nombre.lower() not in admitidos:
            formas += [_forma(f, nombre) for f in FORMAS_CON_ALIAS + FORMAS_CON_ESQUEMA]
        fallas += [f"PASA: {sql!r}" for sql in formas if revisar_sql(sql) == []]
    assert fallas == [], fallas[:10]


async def test_las_funciones_que_coinciden_con_una_columna_conocida_solo_se_admiten_con_alias(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Para las pocas coincidencias (hoy ``path`` y ``sha256``) la forma con alias se admite y las demás no."""
    coincidencias = [n for n in await _nombres_de_funciones(conexion_admin) if n.lower() in _admitidos_tras_un_punto()]
    for nombre in coincidencias:
        assert revisar_sql(_forma("select t.{n} from public.entes t", nombre)) == [], nombre
        assert revisar_sql(_forma("select (t).{n} from public.entes t", nombre)) != [], nombre
        assert revisar_sql(_forma("select $1.{n}", nombre)) != [], nombre


@pytest.mark.usefixtures("revision_encendida")
async def test_con_la_revision_encendida_ninguna_forma_llega_a_la_base(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Como en producción: cada forma se rechaza ANTES de enviarse (``SqlNoPermitido``), en una sola transacción que
    sigue sana al final (nada llegó a la base)."""
    nombres = await _nombres_de_funciones(conexion_admin)
    objetos_grandes = await conexion_admin.fetchval("select count(*) from pg_largeobject_metadata")
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["enlA"])) as bd:
        for nombre in nombres:
            for plantilla in FORMAS_SIEMPRE_RECHAZADAS:
                sql = _forma(plantilla, nombre)
                with pytest.raises(SqlNoPermitido):
                    await bd.fetch(sql)
        assert await bd.fetchval("select public.current_rol()") == "enlace"  # la transacción sigue sana
    assert await conexion_admin.fetchval("select count(*) from pg_largeobject_metadata") == objetos_grandes


def _no_dice_que_falta_la_funcion(error: asyncpg.PostgresError | None) -> bool:
    return not isinstance(
        error, asyncpg.UndefinedColumnError | asyncpg.UndefinedFunctionError | asyncpg.PostgresSyntaxError
    )


async def test_sin_la_revision_la_base_si_ejecuta_estas_formas_ese_era_el_riesgo(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Demuestra que el hueco era real (todo dentro de una transacción que se deshace, con la conexión de administrador
    de la base de prueba; nada de esto lo hace el backend)."""
    transaccion = conexion_admin.transaction()
    await transaccion.start()
    try:
        # 1. ts_stat(text) EJECUTA el SQL que recibe: aquí cambia un ajuste local de la transacción
        await conexion_admin.fetch(
            "select ($1::text).ts_stat", "select to_tsvector(set_config('ce.prueba', 'ejecutado', true))"
        )
        assert await conexion_admin.fetchval("select current_setting('ce.prueba', true)") == "ejecutado"
        # 2. lo_create(oid) crea un objeto grande
        antes = await conexion_admin.fetchval("select count(*) from pg_largeobject_metadata")
        await conexion_admin.fetch("select (0::oid).lo_create")
        assert await conexion_admin.fetchval("select count(*) from pg_largeobject_metadata") == antes + 1
        # 3. current_setting(text) sobre una cadena
        assert await conexion_admin.fetchval("select ('search_path').current_setting") is not None
        # 4. row_to_json sobre una fila entre paréntesis y to_json sobre un arreglo de filas
        assert await conexion_admin.fetchval("select (t).row_to_json from (select 1 as a) t") is not None
        assert await conexion_admin.fetchval("select (array[t])[1].to_json from (select 1 as a) t") is not None
        # 5. el alias de una función escalar: x.ts_stat llama a ts_stat(x)
        error: asyncpg.PostgresError | None = None
        await conexion_admin.execute("savepoint s")
        try:
            await conexion_admin.fetch("select x.ts_stat from unnest(array['select 1']) x")
        except asyncpg.PostgresError as exc:
            error = exc
        await conexion_admin.execute("rollback to savepoint s")
        assert error is not None  # ts_stat se ejecutó y se quejó de lo que devolvió el SQL (no de que faltara)
        assert _no_dice_que_falta_la_funcion(error), error
    finally:
        await transaccion.rollback()
    # y todas esas formas las rechaza la lista blanca
    for sql in (
        "select ($1::text).ts_stat",
        "select (0::oid).lo_create",
        "select ('search_path').current_setting",
        "select (t).row_to_json from (select 1 as a) t",
        "select (array[t])[1].to_json from (select 1 as a) t",
        "select x.ts_stat from unnest(array['select 1']) x",
    ):
        assert revisar_sql(sql) != [], sql


def test_las_relaciones_de_public_se_admiten_pero_solo_con_public() -> None:
    for relacion in sorted(RELACIONES)[:5]:
        assert revisar_sql(f"select 1 from public.{relacion}") == []  # noqa: S608 - nombre de la lista del código
        assert revisar_sql(f"select 1 from otro_esquema.{relacion}") != []  # noqa: S608
