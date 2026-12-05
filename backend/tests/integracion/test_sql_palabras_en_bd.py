"""B-22d, ronda 5 (O-1, O-3 y O-5): las palabras de sintaxis con paréntesis, contra PostgreSQL real.

Qué se comprueba, con PostgreSQL 17 y el esquema del repositorio (``supabase/00_instalar_todo.sql``):

1. Cada palabra de ``PALABRAS_CON_PARENTESIS`` es «reservada» o «de nombre de columna» (``pg_get_keywords()``, catcode R
   o C): no puede ser el nombre de una función. Cada palabra de ``PALABRAS_CON_PARENTESIS_EN_CONTEXTO`` es «no
   reservada» (U) o «reservada, puede ser función» (T): SÍ puede serlo, por eso solo vale en su lugar de la sintaxis.
2. La lista larga ``PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION`` es exactamente lo que dice el catálogo de palabras de
   PostgreSQL (R, T y C sin valores ni tipos) más las 18 de cláusula (todas U). Si PostgreSQL cambia de versión y su
   lista de palabras cambia, la prueba falla y obliga a revisar.
3. Ninguna función de ningún esquema se llama como esas palabras, salvo ``like`` (inmutable) y ``overlaps`` (inmutable o
   estable), sin ``security definer``. Quedan POR VERIFICAR las funciones de las extensiones de Supabase (pgTAP trae
   ``is(...)`` y ``ok(...)``): ``docs/backend/PREGUNTAS_ABIERTAS.md`` (P-20).
4. El riesgo es real: con una función propia con el nombre de la palabra, ``select palabra(1)`` la llama (las 10 que
   pueden serlo) y con una palabra que no puede ser función no la llama. La lista blanca rechaza todas esas llamadas.
5. Para toda palabra de PostgreSQL ``K``: si ``select K like('a', 'a')`` pasa la lista blanca, PostgreSQL NO lo ejecuta
   con éxito (nunca es una llamada a ``like``); así se vigila que ``_termina_una_expresion`` no se equivoque.
6. Las formas legítimas de la sintaxis (``tests/unit/test_sql_palabras_con_parentesis.py::FORMAS_LEGITIMAS`` y las CTE
   con lista de columnas) son SQL válido para PostgreSQL (se preparan en la base real, sin ejecutarlas).
"""

from __future__ import annotations

import asyncpg
import pytest

from control_entes.core.sql_permitido import (
    PALABRAS_CON_PARENTESIS,
    PALABRAS_CON_PARENTESIS_EN_CONTEXTO,
    PALABRAS_DE_CLAUSULA_NO_RESERVADAS,
    PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION,
    revisar_sql,
)
from tests.unit.test_sql_palabras_con_parentesis import FORMAS_LEGITIMAS, SIN_NINGUN_LUGAR

pytestmark = pytest.mark.anyio

# Palabras de PostgreSQL (R, T o C) que SÍ terminan una expresión: un valor o un tipo.
VALORES = frozenset(
    {
        "null", "true", "false", "current_catalog", "current_date", "current_role", "current_time",
        "current_timestamp", "current_user", "localtime", "localtimestamp", "session_user", "system_user", "user",
        "current_schema", "end",
    }
)  # fmt: skip
TIPOS = frozenset(
    {
        "bigint", "bit", "boolean", "char", "character", "dec", "decimal", "float", "int", "integer", "interval",
        "json", "national", "nchar", "numeric", "precision", "real", "smallint", "time", "timestamp", "varchar",
    }
)  # fmt: skip
MARCA = "LLAMADA_A_LA_FUNCION_PROPIA"
# Las que PostgreSQL admite como nombre de función (U o T) entre las de la lista y las dos que se quitaron
PUEDEN_SER_FUNCION = sorted(PALABRAS_CON_PARENTESIS_EN_CONTEXTO | SIN_NINGUN_LUGAR)
# De ellas ya existen en pg_catalog: like (3 firmas) y overlaps (varias). Las demás se crean dentro de la prueba.
YA_EXISTEN = {"like", "overlaps"}


async def _palabras(con: asyncpg.Connection[asyncpg.Record]) -> dict[str, str]:
    filas = await con.fetch("select word::text as palabra, catcode::text as codigo from pg_catalog.pg_get_keywords()")
    return {r["palabra"]: r["codigo"] for r in filas}


async def test_cada_palabra_de_la_lista_tiene_el_tipo_de_palabra_que_la_justifica(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    palabras = await _palabras(conexion_admin)
    assert len(palabras) > 400, "el catálogo de palabras no se leyó: la prueba estaría vacía"
    for p in sorted(PALABRAS_CON_PARENTESIS):
        assert palabras.get(p) in ("R", "C"), f"{p}: {palabras.get(p)} (PostgreSQL la admitiría como función)"
    for p in sorted(PALABRAS_CON_PARENTESIS_EN_CONTEXTO | SIN_NINGUN_LUGAR):
        assert palabras.get(p) in ("U", "T"), f"{p}: {palabras.get(p)} (no puede ser función; sobra su contexto)"


async def test_la_lista_de_palabras_que_no_terminan_una_expresion_es_la_del_catalogo_de_postgresql(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    palabras = await _palabras(conexion_admin)
    esperadas = {p for p, c in palabras.items() if c in ("R", "T", "C")} - VALORES - TIPOS
    del_modulo = PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION - PALABRAS_DE_CLAUSULA_NO_RESERVADAS
    assert sorted(esperadas - del_modulo) == [], "palabras de PostgreSQL que faltan en el módulo"
    assert sorted(del_modulo - esperadas) == [], "palabras del módulo que PostgreSQL ya no trae como reservadas"
    assert {p for p, c in palabras.items() if c in ("R", "T")} >= VALORES, "algún «valor» ya no es reservada"
    assert all(palabras.get(p) == "U" for p in PALABRAS_DE_CLAUSULA_NO_RESERVADAS), sorted(
        p for p in PALABRAS_DE_CLAUSULA_NO_RESERVADAS if palabras.get(p) != "U"
    )
    assert not (VALORES | TIPOS) & PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION


async def test_solo_existen_las_funciones_like_y_overlaps_con_esos_nombres_y_son_inocuas(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    nombres = sorted(PALABRAS_CON_PARENTESIS | PALABRAS_CON_PARENTESIS_EN_CONTEXTO | SIN_NINGUN_LUGAR)
    filas = await conexion_admin.fetch(
        """
        select n.nspname::text as esquema, p.proname::text as nombre, p.oid::regprocedure::text as firma,
               p.provolatile::text as volatilidad, p.prosecdef as security_definer
          from pg_catalog.pg_proc p
          join pg_catalog.pg_namespace n on n.oid = p.pronamespace
         where p.proname = any ($1::text[])
         order by 1, 3
        """,
        nombres,
    )
    assert {r["nombre"] for r in filas} == YA_EXISTEN, [r["firma"] for r in filas]
    assert {r["esquema"] for r in filas} == {"pg_catalog"}
    assert len(filas) >= 4
    for r in filas:
        assert r["volatilidad"] in ("i", "s"), r["firma"]
        assert r["security_definer"] is False, r["firma"]
    # ``collation for (x)`` llama a pg_collation_for(any): estable
    assert (
        await conexion_admin.fetchval("select provolatile::text from pg_proc where proname = 'pg_collation_for'") == "s"
    )


async def test_una_funcion_propia_con_el_nombre_de_la_palabra_si_se_llama_y_la_lista_blanca_lo_rechaza(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """El riesgo es real: con una función de ese nombre (como la ``is`` de pgTAP), ``select palabra(1)`` la ejecuta.
    Todo dentro de una transacción que se deshace; nada de esto lo hace el backend."""
    transaccion = conexion_admin.transaction()
    await transaccion.start()
    try:
        nuevas = [p for p in PUEDEN_SER_FUNCION if p not in YA_EXISTEN]
        for p in nuevas + sorted(PALABRAS_CON_PARENTESIS):
            await conexion_admin.execute(
                f"create function public.\"{p}\"(int) returns text language sql as $$ select '{MARCA}'::text $$"
            )
        llamadas: dict[str, bool] = {}
        for p in nuevas + sorted(PALABRAS_CON_PARENTESIS):
            savepoint = conexion_admin.transaction()
            await savepoint.start()
            try:
                filas = await conexion_admin.fetch(f"select {p}(1)")  # p. ej. ``select limit(1)`` no da columnas
                llamadas[p] = any(MARCA in map(str, fila.values()) for fila in filas)
            except asyncpg.PostgresError:
                llamadas[p] = False  # error de sintaxis o de tipos: no la llamó
            finally:
                await savepoint.rollback()
        # las que pueden ser función SÍ llaman a la función propia
        llaman = sorted(p for p in nuevas if llamadas[p])
        assert llaman == sorted(nuevas), {p: llamadas[p] for p in nuevas}
        # las demás nunca
        assert [p for p in PALABRAS_CON_PARENTESIS if llamadas[p]] == []
        # like y overlaps (de pg_catalog) también se llaman como función
        assert await conexion_admin.fetchval("select like('a', 'a')") is True
        assert await conexion_admin.fetchval("select overlaps(now(), now(), now(), now())") in (True, False)
    finally:
        await transaccion.rollback()
    for p in PUEDEN_SER_FUNCION:
        assert revisar_sql(f"select {p}(1)"), p


async def test_si_la_consulta_pasa_la_lista_blanca_postgresql_no_la_ejecuta_como_llamada_a_like(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Para cada palabra K de PostgreSQL: ``select K like('a', 'a')`` y ``select K ilike('a', 'a')``. Si pasan la lista
    blanca (K «termina una expresión»), PostgreSQL debe dar error (K es una columna, un valor...: operador, nunca
    llamada). Si alguna se ejecutara con éxito, K sería un prefijo (como ``all`` o ``distinct``) mal clasificado."""
    palabras = sorted(await _palabras(conexion_admin))
    revisadas = 0
    pasan: list[str] = []
    for k in palabras:
        for operador in ("like", "ilike"):
            sql = f"select {k} {operador}('a', 'a')"
            if revisar_sql(sql):
                continue
            pasan.append(sql)
            try:
                filas = await conexion_admin.fetch(sql)
            except asyncpg.PostgresError:
                revisadas += 1
                continue
            raise AssertionError(f"PASA la lista blanca y PostgreSQL la ejecutó: {sql!r} -> {filas!r}")
    assert revisadas == len(pasan) > 10, "la prueba casi no tuvo casos: revise la lista"
    assert not [s for s in pasan if " all " in s or " distinct " in s]


async def test_las_formas_legitimas_son_sql_valido_en_postgresql(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Se PREPARAN en la base real (PostgreSQL las analiza sin ejecutarlas): lo que la lista blanca admite en su
    contexto es sintaxis válida, no solo texto que a este analizador le parece bien."""

    extra = [
        "with c(a, b) as (select 1, 2) select a, b from c",
        "with recursive c(n) as (select 1) select n from c",
        "with a as (select 1), c(x, y) as (select 1, 2) select x, y from c",
        "with c(a) as materialized (select 1) select a from c",
    ]
    for sql in [*FORMAS_LEGITIMAS, *extra]:
        try:
            await conexion_admin.prepare(sql)
        except asyncpg.PostgresError as exc:
            raise AssertionError(f"PostgreSQL no acepta {sql!r}: {exc}") from exc
        assert revisar_sql(sql) == [], sql


async def test_overlaps_y_collation_for_se_ejecutan_y_no_llaman_nada_peligroso(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    assert await conexion_admin.fetchval("select (now(), now()) overlaps (now(), now())") is True
    assert await conexion_admin.fetchval("select collation for ('a'::text)") is not None
    assert revisar_sql("select (now(), now()) overlaps (now(), now())") == []
    assert revisar_sql("select collation for ('a'::text)") == []
