"""B-22c, ronda 3 (N2): la notación de atributo llama a funciones sin paréntesis.

En PostgreSQL ``t.row_to_json`` equivale a ``row_to_json(t)`` cuando ``t`` es una fila y la función recibe UN
argumento de tipo fila. La lista blanca de SQL (``core/sql_permitido.py``, regla 3) mira las llamadas con paréntesis,
así que esta forma las esquivaba (``.validacion/ronda2_validador_1.py``, B1).

Lo que realmente protege no es un analizador de texto sino que NINGUNA función alcanzable así tenga efectos. Estas
pruebas lo comprueban contra PostgreSQL con el esquema del repositorio:

1. en ``public`` (y en cualquier esquema que no sea ``pg_catalog``) no existe ninguna función de un solo argumento
   obligatorio de tipo fila, ``record`` o polimórfico: si alguien la agrega en un script nuevo, la prueba falla y
   obliga a revisarla;
2. las de ``pg_catalog`` con esa firma son todas inmutables o estables y ninguna es ``security definer``;
3. la lista cerrada ``FUNCIONES_DE_UNA_FILA`` de ``core/sql_permitido.py`` coincide con lo que trae esta versión de
   PostgreSQL (si una versión nueva agrega una, la prueba falla y se revisa).

Por verificar: los esquemas de extensiones de Supabase (``extensions``...) y la versión de PostgreSQL de producción;
aquí solo se revisa la base de prueba (PostgreSQL 17.12 con ``supabase_simulado.sql``).
"""

from __future__ import annotations

import asyncpg
import pytest

from control_entes.core.sql_permitido import FUNCIONES_DE_UNA_FILA, FUNCIONES_PERMITIDAS, revisar_sql

pytestmark = pytest.mark.anyio

# Funciones que reciben UN argumento obligatorio de tipo fila o polimórfico (una fila encaja en todos ellos).
CONSULTA_DE_FUNCIONES_DE_UNA_FILA = """
select n.nspname::text as esquema, p.proname::text as nombre, p.oid::regprocedure::text as firma,
       p.provolatile::text as volatilidad, p.prosecdef as security_definer
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
 where p.prokind = 'f'
   and p.pronargs >= 1
   and p.pronargs - p.pronargdefaults <= 1
   and n.nspname not in ('information_schema', 'pg_toast')
   and (
        p.proargtypes[0] = any (array['record'::regtype, 'anyelement'::regtype, '"any"'::regtype,
                                      'anynonarray'::regtype, 'anycompatible'::regtype,
                                      'anycompatiblenonarray'::regtype])
        or exists (select 1 from pg_catalog.pg_type t where t.oid = p.proargtypes[0] and t.typtype = 'c')
   )
 order by 1, 2
"""


async def _funciones(conexion: asyncpg.Connection[asyncpg.Record]) -> list[asyncpg.Record]:
    return await conexion.fetch(CONSULTA_DE_FUNCIONES_DE_UNA_FILA)


async def test_fuera_de_pg_catalog_no_hay_funciones_de_un_solo_argumento_de_tipo_fila(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Un script nuevo que cree ``public.f(una_tabla)`` o ``f(record)`` haría que ``t.f`` la llame sin paréntesis."""
    otras = [f"{r['esquema']}: {r['firma']}" for r in await _funciones(conexion_admin) if r["esquema"] != "pg_catalog"]
    assert otras == []


async def test_las_de_pg_catalog_no_tienen_efectos(conexion_admin: asyncpg.Connection[asyncpg.Record]) -> None:
    filas = [r for r in await _funciones(conexion_admin) if r["esquema"] == "pg_catalog"]
    assert filas, "la consulta no encontró nada: la prueba estaría vacía"
    con_efectos = [r["firma"] for r in filas if r["volatilidad"] not in ("i", "s") or r["security_definer"]]
    assert con_efectos == []


async def test_la_lista_cerrada_coincide_con_la_base(conexion_admin: asyncpg.Connection[asyncpg.Record]) -> None:
    """Las que no empiezan por ``pg_`` (la regla 4 ya rechaza esas palabras) y no están ya permitidas."""
    nombres = {
        r["nombre"]
        for r in await _funciones(conexion_admin)
        if r["esquema"] == "pg_catalog"
        and not r["nombre"].startswith("pg_")
        and r["nombre"] not in FUNCIONES_PERMITIDAS
    }
    assert nombres == set(FUNCIONES_DE_UNA_FILA), (
        sorted(nombres - set(FUNCIONES_DE_UNA_FILA)),
        sorted(set(FUNCIONES_DE_UNA_FILA) - nombres),
    )


@pytest.mark.parametrize("nombre", sorted(FUNCIONES_DE_UNA_FILA))
async def test_la_lista_blanca_rechaza_la_notacion_de_atributo_de_cada_una(
    conexion_admin: asyncpg.Connection[asyncpg.Record], nombre: str
) -> None:
    """Rechazada por texto Y, para demostrar que el riesgo era real, la base SÍ la acepta cuando la forma es válida."""
    sql = f"select t.{nombre} from (select 1 as a) t"  # noqa: S608 - nombre sale de la lista cerrada del código
    assert revisar_sql(sql) != []
    # Sin la lista blanca, la base ENTREGA la fila a la función (puede devolver o quejarse del argumento, pero no dice
    # que la columna o la función no existen): ese era el camino abierto.
    error: asyncpg.PostgresError | None = None
    try:
        await conexion_admin.fetch(sql)
    except asyncpg.PostgresError as exc:
        error = exc
    assert not isinstance(
        error, asyncpg.UndefinedColumnError | asyncpg.UndefinedFunctionError | asyncpg.PostgresSyntaxError
    )
