"""B-22d, ronda 6: prueba DIFERENCIAL de la lista blanca de SQL contra PostgreSQL (el validador de la ronda 5 rompió la
ronda 5 con ``fetch first like($1, $2)``, ``fetch next join(1)`` y ``join ... on conflict(e.id)``).

La idea. La lista blanca (``core/sql_permitido.py``) es un analizador de TEXTO; PostgreSQL es quien manda. Para cada
palabra de sintaxis seguida de «(» (``PALABRAS_CON_PARENTESIS``, ``CONTEXTOS_DE_SINTAXIS`` y las dos que se quitaron,
``is`` y ``partition``) se crea en una base temporal una función TRAMPA con ese nombre (``public."like"(...)``), que al
ejecutarse lanza el error ``CE999``. Después se arman consultas combinando CADA palabra de ``pg_get_keywords()`` (las
cuatro categorías) como palabra anterior con cada palabra trampa seguida de «(», en varias plantillas (tras el
``from``, el ``select``, ``where``, ``order by``, ``join``, ``on``, ``limit``, ``offset``, ``fetch``, ``insert``,
``update``, ``delete``, una CTE...). La invariante:

    SI LA LISTA BLANCA DICE «PASA», POSTGRESQL NO PUEDE HABER EJECUTADO NINGUNA TRAMPA.

(La trampa lanza un error en lugar de anotar en una tabla porque una anotación se desharía junto con la sentencia si
esta falla después; el error no se puede perder. El mismo ``CE999`` sale aunque la consulta falle por otra razón más
adelante.) Los ataques conocidos (los 4 del validador de la ronda 5, el signo Kelvin y ``select ... into``) se ejecutan
además en crudo contra PostgreSQL: así se comprueba que el método sí detecta la llamada y que la lista blanca rechaza
justo esos textos. Todo dentro de una transacción que se deshace; nada toca Supabase.
"""

from __future__ import annotations

import re
from collections.abc import AsyncIterator
from dataclasses import dataclass, field

import asyncpg
import pytest

from control_entes.core.sql_permitido import (
    CONTEXTOS_DE_SINTAXIS,
    PALABRAS_CON_PARENTESIS,
    PALABRAS_DE_POSTGRESQL,
    revisar_sql,
)

pytestmark = pytest.mark.anyio

CODIGO = "CE999"
PALABRAS_TRAMPA = sorted(PALABRAS_CON_PARENTESIS | frozenset(CONTEXTOS_DE_SINTAXIS) | {"is", "partition"})
# Lo que puede ir antes de la trampa y NO es una palabra de PostgreSQL (un alias, un cierre, un valor, un nombre).
ANTERIORES_QUE_NO_SON_PALABRAS = [
    "", ",", ")", "]", "1", "'a'", "zz", "e.id", "e.nombre", "e.first", "e.id::text", "(e.id)",
]  # fmt: skip

# (prefijo; la palabra anterior K va en «{K}», la trampa en «{W}», sufijo, argumento). El argumento es del tipo que pide
# el lugar de la consulta (``true`` en un where; ``1`` en un limit): si el tipo no cuadra, PostgreSQL falla ANTES de
# ejecutar la función y la prueba no vería la llamada.
PLANTILLAS: list[tuple[str, str, str]] = [
    ("select e.nombre from public.entes e {K} {W}", "1", ""),
    ("select e.nombre from public.entes e {K} {W}", "true", ""),
    ("select {K} {W}", "1", " from public.entes e"),
    ("select e.nombre, {K} {W}", "1", " from public.entes e"),
    ("select e.activo {K} {W}", "true", " from public.entes e"),
    ("select e.nombre from public.entes e where {K} {W}", "true", ""),
    ("select e.nombre from public.entes e where e.id = 1 {K} {W}", "true", ""),
    ("select e.nombre from public.entes e where e.id = 1 and {K} {W}", "true", ""),
    ("select e.nombre from public.entes e group by e.id {K} {W}", "1", ""),
    ("select e.nombre from public.entes e order by {K} {W}", "1", ""),
    ("select e.nombre from public.entes e order by e.nombre {K} {W}", "1", ""),
    ("select e.nombre from public.entes e join public.dependencias d {K} {W}", "true", ""),
    ("select e.nombre from public.entes e join public.dependencias d on {K} {W}", "true", ""),
    ("select e.nombre from public.entes e join public.dependencias d on e.id = d.id {K} {W}", "true", ""),
    ("select e.nombre from public.entes e limit {K} {W}", "1", ""),
    ("select e.nombre from public.entes e offset {K} {W}", "1", ""),
    ("select e.nombre from public.entes e fetch {K} {W}", "1", " rows only"),
    ("select e.nombre from public.entes e fetch first {K} {W}", "1", " rows only"),
    ("insert into public.entes (nombre) values ('x') {K} {W}", "1", ""),
    ("insert into public.entes (nombre) select e.nombre || 'y' from public.entes e {K} {W}", "1", ""),
    (
        "insert into public.entes (nombre) select e.nombre || 'y' from public.entes e"
        " join public.dependencias d on e.id = d.id {K} {W}",
        "true",
        "",
    ),
    ("update public.entes e set nombre = 'x' where {K} {W}", "true", ""),
    ("update public.entes set nombre = {K} {W}", "'a'", ""),
    ("delete from public.entes {K} {W}", "1", ""),
    ("with c as (select {K} {W}", "1", ") select 1 from c"),
    ("select 1 from (select 1) q {K} {W}", "true", ""),
    # Ronda 7 (validador de la ronda 6): ``distinct on (...)`` y otros prefijos que terminan en «)» donde PostgreSQL
    # espera el comienzo de una expresión. La palabra anterior vacía ("") es el ataque directo
    # ``distinct on (e.id) like(1)``.
    ("select distinct on (e.id) {K} {W}", "1", " from public.entes e"),
    ("select distinct on (e.id, e.nombre) {K} {W}", "1", " from public.entes e"),
    ("insert into public.entes (nombre) select distinct on (e.id) {K} {W}", "'a'", " from public.entes e"),
    ("with c as (select distinct on (e.id) {K} {W}", "1", " as x from public.entes e) select x from c"),
    (
        "select e.nombre from public.entes e where e.id in (select distinct on (d.id) {K} {W}",
        "1",
        " from public.dependencias d)",
    ),
    ("select e.nombre from public.entes e where e.id in (1) {K} {W}", "true", ""),
    ("select count(*) filter (where true) {K} {W}", "1", " from public.entes e"),
    ("select e.id from public.entes e group by (e.id) {K} {W}", "1", ""),
]

# La prueba de las palabras que PostgreSQL no admite como función usa solo estas plantillas (por el tiempo).
PLANTILLAS_DE_LA_PRUEBA_B = (
    ("select e.nombre from public.entes e {K} {W}", "1", ""),
    ("select {K} {W}", "1", " from public.entes e"),
    ("select e.nombre from public.entes e where {K} {W}", "true", ""),
    ("select e.nombre from public.entes e order by {K} {W}", "1", ""),
)

# Ataques conocidos: el texto que ve la lista blanca (con ``$1``, ``$2``) y el que se ejecuta en crudo (literales).
ATAQUES_DEL_VALIDADOR = [
    "select e.nombre from public.entes e fetch first like($1, $2) rows only",
    "select e.nombre from public.entes e fetch next join(1) rows only",
    "select e.nombre from public.entes e fetch first ilike(1) rows only",
    "select e.nombre from public.entes e join public.dependencias d on conflict(e.id)",
]
OTROS_ATAQUES = [
    # insert ... select ... join ... on conflict(...): el ``on`` es el de la unión
    "insert into public.entes (nombre) select e.nombre || 'y' from public.entes e join public.dependencias d"
    " on conflict(e.id)",
    "select e.nombre from public.entes e where e.id = 1 fetch first join(1) rows only",
    "select e.nombre from public.entes e offset 0 rows fetch next ilike(1) rows only",
    "select e.nombre from public.entes e order by e.nombre fetch first like(1) rows only",
]
# Ronda 7 (validador de la ronda 6, bloqueante 1): la tabla de ataques de ``distinct on (...)`` y variantes con la
# fila (``like(e)``)
ATAQUES_TRAS_DISTINCT_ON = [
    "select distinct on (e.id) like(1) from public.entes e",
    "select distinct on (e.id) ilike(1) from public.entes e",
    "select distinct on (e.id) join(1) from public.entes e",
    "select distinct on (e.id) over(1) from public.entes e",
    "select distinct on (e.id) filter(1) from public.entes e",
    "select distinct on (e.id) overlaps(1) from public.entes e",
    "select distinct on (e.id) not like(true) from public.entes e",
    "SeLeCt DiStInCt On (e.id) LiKe(1) FrOm public.entes e",
    "select distinct on (e.id) /* c */ join /* c */ (1) from public.entes e",
    "with c as (select distinct on (e.id) like(1) as x from public.entes e) select x from c",
    "insert into public.entes (nombre) select distinct on (e.id) like(e.nombre) from public.entes e",
    "delete from public.entes d where d.id in (select distinct on (e.id) join(e.id) from public.entes e)",
    "update public.entes x set nombre = 'a' where x.id in (select distinct on (e.id) over(e.id) from public.entes e)",
    "select distinct on (e.id, e.nombre) filter(e.id) from public.entes e",
    "select distinct on ((e.id)) overlaps(e.id) from public.entes e",
    "select distinct on (e.id) like(e) from public.entes e",
    "select distinct on (e.id) ilike(e) from public.entes e",
]


async def _crear_trampas(con: asyncpg.Connection[asyncpg.Record], nombres: list[str]) -> None:
    for nombre in nombres:
        cuerpo = f"begin raise exception using errcode = '{CODIGO}', message = 'TRAMPA {nombre}'; end"
        await con.execute(f'create function public."{nombre}"() returns boolean language plpgsql as $f$ {cuerpo} $f$')
        for argumentos in ("anyelement", "anyelement, anyelement", "anyelement, anyelement, anyelement"):
            await con.execute(
                f'create function public."{nombre}"({argumentos}) returns anyelement language plpgsql as $f$ {cuerpo} $f$'  # noqa: E501
            )
        # Ronda 7: con el tipo fila (``like(e)`` con ``e`` un alias de public.entes) la resolución de PostgreSQL escoge
        # esta
        # firma, más específica que ``anyelement``
        await con.execute(
            f'create function public."{nombre}"(public.entes) returns boolean language plpgsql as $f$ {cuerpo} $f$'
        )


async def _llamo_a_la_trampa(con: asyncpg.Connection[asyncpg.Record], sql: str) -> bool:
    """Ejecuta ``sql`` dentro de un punto de guardado que se deshace. Cierto si PostgreSQL ejecutó una trampa."""
    punto = con.transaction()
    await punto.start()
    try:
        await con.execute(sql)
    except asyncpg.PostgresError as exc:
        return exc.sqlstate == CODIGO
    finally:
        await punto.rollback()
    return False


async def _palabras_de_postgresql(con: asyncpg.Connection[asyncpg.Record]) -> list[str]:
    filas = await con.fetch("select word::text as palabra from pg_catalog.pg_get_keywords() order by 1")
    return [r["palabra"] for r in filas]


@pytest.fixture
async def con_trampas(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> AsyncIterator[asyncpg.Connection[asyncpg.Record]]:
    """La base de prueba con una función trampa por cada palabra de ``PALABRAS_TRAMPA`` (se deshace al terminar)."""
    transaccion = conexion_admin.transaction()
    await transaccion.start()
    await conexion_admin.execute("set local search_path = public, pg_catalog")
    await _crear_trampas(conexion_admin, PALABRAS_TRAMPA)
    try:
        yield conexion_admin
    finally:
        await transaccion.rollback()


@pytest.fixture
async def con_trampas_ruta_por_defecto(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> AsyncIterator[asyncpg.Connection[asyncpg.Record]]:
    """Igual que ``con_trampas`` pero SIN fijar el ``search_path`` (ronda 7): con el valor por defecto de la base,
    ``pg_catalog`` va primero y una función de ``pg_catalog`` con la misma firma (``like(text, text)``) le gana a la
    trampa; la ruta ``public, pg_catalog`` de ``con_trampas`` solo prueba la otra mitad."""
    transaccion = conexion_admin.transaction()
    await transaccion.start()
    ruta = await conexion_admin.fetchval("show search_path")
    assert "pg_catalog" not in ruta, f"la ruta por defecto ya no es la esperada: {ruta!r}"
    await _crear_trampas(conexion_admin, PALABRAS_TRAMPA)
    try:
        yield conexion_admin
    finally:
        await transaccion.rollback()


async def test_las_trampas_y_las_plantillas_funcionan_el_metodo_si_detecta_la_llamada(
    con_trampas: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Controles positivos: sin ellos «ninguna trampa ejecutada» podría ser solo una prueba que no mira nada."""
    # 1. las palabras que PostgreSQL admite como función (U o T) SÍ ejecutan la trampa en ``select palabra(1)``
    claves = {r["palabra"]: r["codigo"] for r in await con_trampas.fetch(
        "select word::text as palabra, catcode::text as codigo from pg_catalog.pg_get_keywords()"
    )}  # fmt: skip
    pueden_ser_funcion = [p for p in PALABRAS_TRAMPA if claves[p] in ("U", "T")]
    assert len(pueden_ser_funcion) >= 12, pueden_ser_funcion
    for palabra in pueden_ser_funcion:
        assert await _llamo_a_la_trampa(con_trampas, f"select {palabra}(1)"), palabra
        assert revisar_sql(f"select {palabra}(1)"), palabra
    # 2. cada plantilla está «viva»: con alguna palabra anterior, PostgreSQL llega a ejecutar la trampa
    candidatas = [
        "",
        "where", "and", "or", "not", "select", "from", "on", "limit", "offset", "fetch", "first", "next", "join", "by",
        "as", "then", "else", "when", "in", "any", "all", "distinct", "values", "using", "set", "like", "is",
        ",", "having",
    ]  # fmt: skip
    muertas = []
    for prefijo, argumento, sufijo in PLANTILLAS:
        viva = False
        for k in candidatas:
            for w in ("like", "join", "ilike", "filter", "over", "conflict", "set", "by", "materialized", "overlaps"):
                for a in dict.fromkeys((argumento, "1", "true", "'a'")):
                    sql = prefijo.format(K=k, W=f"{w}({a})") + sufijo
                    if await _llamo_a_la_trampa(con_trampas, sql):
                        viva = True
                        break
                if viva:
                    break
            if viva:
                break
        if not viva:
            muertas.append(prefijo + sufijo)
    assert muertas == [], f"plantillas que nunca llaman a la trampa (la prueba no vería nada): {muertas}"


@pytest.mark.parametrize("ataque", [*ATAQUES_DEL_VALIDADOR, *OTROS_ATAQUES, *ATAQUES_TRAS_DISTINCT_ON])
async def test_los_ataques_conocidos_ejecutan_la_trampa_en_postgresql_y_la_lista_blanca_los_rechaza(
    con_trampas: asyncpg.Connection[asyncpg.Record], ataque: str
) -> None:
    en_crudo = ataque.replace("$1", "1").replace("$2", "2")
    # ``on conflict(e.id)`` como condición de una unión pide un booleano: una trampa con ``bigint`` que devuelve boolean
    for nombre in ("conflict",):
        await con_trampas.execute(
            f'create function public."{nombre}"(bigint) returns boolean language plpgsql as $f$'
            f" begin raise exception using errcode = '{CODIGO}'; end $f$"
        )
    assert await _llamo_a_la_trampa(con_trampas, en_crudo), f"PostgreSQL no ejecutó la trampa con {en_crudo!r}"
    assert revisar_sql(ataque), f"PASA la lista blanca: {ataque!r}"
    assert revisar_sql(en_crudo), f"PASA la lista blanca: {en_crudo!r}"


@pytest.mark.parametrize("ataque", ATAQUES_TRAS_DISTINCT_ON)
async def test_los_ataques_tras_distinct_on_con_la_ruta_de_busqueda_por_defecto(
    con_trampas_ruta_por_defecto: asyncpg.Connection[asyncpg.Record], ataque: str
) -> None:
    """Lo mismo con el ``search_path`` por defecto de la base (``pg_catalog`` primero, como en producción): la trampa
    de ``public`` también se ejecuta y la lista blanca también rechaza el texto."""
    assert await _llamo_a_la_trampa(con_trampas_ruta_por_defecto, ataque), (
        f"PostgreSQL no ejecutó la trampa: {ataque!r}"
    )
    assert revisar_sql(ataque), f"PASA la lista blanca: {ataque!r}"


async def test_el_signo_kelvin_no_se_cuela_como_una_columna_conocida(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """``t.oK`` (con el signo Kelvin U+212A): Python lo pasa a ``ok`` (columna conocida) y PostgreSQL lo toma por otro
    nombre, así que llama a la función ``"oK"(t)``."""
    kelvin = chr(0x212A)  # signo Kelvin
    transaccion = conexion_admin.transaction()
    await transaccion.start()
    try:
        await conexion_admin.execute(
            f'create function public."o{kelvin}"(public.entes) returns text language plpgsql as $f$'
            f" begin raise exception using errcode = '{CODIGO}'; end $f$"
        )
        sql = f"select t.o{kelvin} from public.entes t"
        assert await conexion_admin.fetchval("select count(*) from public.entes") > 0, "sin filas no se llama a nada"
        assert await _llamo_a_la_trampa(conexion_admin, sql)
        assert revisar_sql(sql), "PASA la lista blanca"
        assert revisar_sql(f"select t.o{kelvin}(t) from public.entes t")
        assert revisar_sql("select t.ok from public.entes t") == [], "ok sí es una columna conocida (regla 7)"
    finally:
        await transaccion.rollback()


async def test_select_into_con_insert_como_alias_crea_una_tabla_y_la_lista_blanca_lo_rechaza(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """``select e.nombre insert into zzz from ...``: ``insert`` es un alias (palabra no reservada) y lo que sigue es
    ``select ... into``, que CREA la tabla ``zzz``. La regla de «into solo tras insert» lo dejaba pasar."""
    transaccion = conexion_admin.transaction()
    await transaccion.start()
    try:
        for sql in ("select e.nombre insert into zzz_ataque from public.entes e",):
            punto = conexion_admin.transaction()
            await punto.start()
            try:
                await conexion_admin.execute(sql)
                nombre = sql.split("into ")[1].split()[0].rstrip(")")
                creada = await conexion_admin.fetchval("select to_regclass($1) is not null", f"public.{nombre}")
            finally:
                await punto.rollback()
            assert creada, f"PostgreSQL no creó la tabla con {sql!r}"
            assert revisar_sql(sql), f"PASA la lista blanca: {sql!r}"
    finally:
        await transaccion.rollback()
    # lo legítimo sigue pasando
    assert revisar_sql("insert into public.entes (nombre) values ($1)") == []
    assert revisar_sql("with c as (select 1 as a) insert into public.entes (nombre) select a::text from c") == []
    assert revisar_sql("with i as (insert into public.entes (nombre) values ($1) returning id) select id from i") == []


@dataclass(slots=True)
class Resultado:
    combinaciones: int = 0
    pasan: int = 0
    ejecutadas: int = 0
    ejecutaron_la_trampa: list[str] = field(default_factory=list)


async def _recorrer(
    con: asyncpg.Connection[asyncpg.Record],
    trampas: list[str],
    plantillas: list[tuple[str, str, str]],
    anteriores: list[str],
    *,
    variantes_de_argumento: bool,
) -> Resultado:
    """Prueba cada combinación (plantilla, palabra anterior, trampa). Si la lista blanca dice «pasa», se ejecuta en
    PostgreSQL (con los otros tipos de argumento, si se pide) y se anota si llamó a una trampa."""
    combinaciones = pasan = ejecutadas = 0
    ejecutaron_la_trampa: list[str] = []
    for prefijo, argumento, sufijo in plantillas:
        for k in anteriores:
            for w in trampas:
                combinaciones += 1
                if revisar_sql(prefijo.format(K=k, W=f"{w}({argumento})") + sufijo):
                    continue
                pasan += 1
                # PASA la lista blanca: PostgreSQL no puede llamar a la trampa (ni con el argumento de la plantilla ni
                # con los de los otros tipos, por si el lugar de la consulta admite otro)
                argumentos = (argumento, "1", "true", "'a'", "e", "e.id") if variantes_de_argumento else (argumento,)
                for otro in dict.fromkeys(argumentos):
                    variante = prefijo.format(K=k, W=f"{w}({otro})") + sufijo
                    if revisar_sql(variante):
                        continue
                    if await _llamo_a_la_trampa(con, variante):
                        ejecutaron_la_trampa.append(variante)
                    else:
                        ejecutadas += 1
    return Resultado(combinaciones, pasan, ejecutadas, ejecutaron_la_trampa)


async def _palabras_por_categoria(con: asyncpg.Connection[asyncpg.Record]) -> tuple[list[str], list[str]]:
    filas = await con.fetch("select word::text as palabra, catcode::text as codigo from pg_catalog.pg_get_keywords()")
    codigo = {r["palabra"]: r["codigo"] for r in filas}
    pueden = [p for p in PALABRAS_TRAMPA if codigo[p] in ("U", "T")]
    no_pueden = [p for p in PALABRAS_TRAMPA if codigo[p] in ("R", "C")]
    assert sorted(pueden + no_pueden) == PALABRAS_TRAMPA
    return pueden, no_pueden


async def test_diferencial_palabras_que_pueden_ser_funcion_si_pasa_postgresql_no_ejecuta_la_trampa(
    con_trampas: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Las 12 palabras que PostgreSQL SÍ admite como nombre de función (U o T): todas las palabras de
    ``pg_get_keywords()`` (y unos cuantos nombres que no son palabras) como palabra anterior, en cada plantilla, con
    cada tipo de argumento. Es la prueba que habría atrapado los dos bloqueantes de la ronda 5."""
    palabras = await _palabras_de_postgresql(con_trampas)
    assert sorted(palabras) == sorted(PALABRAS_DE_POSTGRESQL), "la lista del módulo no es la del catálogo del servidor"
    pueden, _ = await _palabras_por_categoria(con_trampas)
    anteriores = [*palabras, *ANTERIORES_QUE_NO_SON_PALABRAS]
    r = await _recorrer(con_trampas, pueden, PLANTILLAS, anteriores, variantes_de_argumento=True)
    print(  # noqa: T201 - cifras para el informe de la ronda
        f"\nDIFERENCIAL A: {len(palabras)} palabras de PostgreSQL + {len(ANTERIORES_QUE_NO_SON_PALABRAS)} nombres como"
        f" palabra anterior x {len(pueden)} palabras trampa ({', '.join(pueden)}) x {len(PLANTILLAS)} plantillas ="
        f" {r.combinaciones} combinaciones; pasan la lista blanca {r.pasan}; ejecutadas en PostgreSQL (con"
        f" variantes de argumento) {r.ejecutadas}; trampas ejecutadas {len(r.ejecutaron_la_trampa)}"
    )
    assert r.ejecutaron_la_trampa == [], (
        f"PASAN la lista blanca y PostgreSQL ejecutó la trampa: {r.ejecutaron_la_trampa[:10]}"
    )
    assert r.combinaciones == len(anteriores) * len(pueden) * len(PLANTILLAS)
    assert r.pasan > 100, "casi nada pasa la lista blanca: la prueba no ejercita lo importante"


async def test_diferencial_palabras_que_no_pueden_ser_funcion_postgresql_nunca_ejecuta_la_trampa(
    con_trampas: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Las 35 palabras reservadas o de nombre de columna (R o C) que la lista blanca acepta con «(» en cualquier lugar:
    PostgreSQL no puede llamarlas como función, ni con una función propia de ese nombre. Mismas palabras anteriores,
    en cuatro de las plantillas (después del ``from``, en la lista del ``select``, en un ``where`` y en un
    ``order by``) para que la prueba dure lo razonable."""
    palabras = await _palabras_de_postgresql(con_trampas)
    _, no_pueden = await _palabras_por_categoria(con_trampas)
    cuatro = list(PLANTILLAS_DE_LA_PRUEBA_B)
    assert all(p in PLANTILLAS for p in cuatro)
    anteriores = [*palabras, *ANTERIORES_QUE_NO_SON_PALABRAS]
    r = await _recorrer(con_trampas, no_pueden, cuatro, anteriores, variantes_de_argumento=False)
    print(  # noqa: T201 - cifras para el informe de la ronda
        f"\nDIFERENCIAL B: {len(anteriores)} palabras anteriores x {len(no_pueden)} palabras trampa R/C x"
        f" {len(cuatro)} plantillas = {r.combinaciones} combinaciones; pasan la lista blanca {r.pasan};"
        f" ejecutadas en PostgreSQL {r.ejecutadas}; trampas ejecutadas {len(r.ejecutaron_la_trampa)}"
    )
    assert r.ejecutaron_la_trampa == [], f"PostgreSQL ejecutó la trampa: {r.ejecutaron_la_trampa[:10]}"
    assert r.combinaciones == len(anteriores) * len(no_pueden) * len(cuatro)


# Sentencias de muestra con paréntesis en las formas de la gramática que se pudieron escribir (ronda 7). Se inserta una
# llamada a la trampa tras CADA «)» de cada una (ver la prueba diferencial C, más abajo).
SENTENCIAS_DE_MUESTRA = [
    "select distinct on (e.id) e.nombre from public.entes e",
    "select distinct on (e.id, e.nombre) e.id from public.entes e",
    "select distinct on ((e.id)) e.id from public.entes e",
    "select distinct (e.id) from public.entes e",
    "select all (e.id) from public.entes e",
    "select (e.id) from public.entes e",
    "select e.id, (e.id + 1) as x from public.entes e",
    "select count(*) from public.entes e",
    "select count(distinct (e.id)) from public.entes e",
    "select count(*) filter (where e.id > 0) from public.entes e",
    "select count(*) over (partition by e.id order by e.id) from public.entes e",
    "select row_number() over (order by e.id) as n from public.entes e",
    "select e.id from public.entes e where e.id in (1, 2)",
    "select e.id from public.entes e where e.id not in (select d.id from public.dependencias d)",
    "select e.id from public.entes e where exists (select 1 from public.dependencias d)",
    "select e.id from public.entes e where e.id = any (array[1, 2])",
    "select e.id from public.entes e where (e.id, e.nombre) = (1, 'a')",
    "select e.id from public.entes e where (e.id, 1) overlaps (2, 3)",
    "select e.id from public.entes e where e.id between (1) and (2)",
    "select e.id from public.entes e where case when (e.id > 1) then true else (false) end",
    "select e.id from public.entes e group by (e.id)",
    "select e.id from public.entes e group by e.id having (count(*) > 1)",
    "select e.id from public.entes e order by (e.id)",
    "select e.id from public.entes e order by e.id limit (1)",
    "select e.id from public.entes e order by e.id offset (1)",
    "select e.id from public.entes e order by e.id fetch first (1) rows only",
    "select e.id from public.entes e join public.dependencias d on (e.id = d.id)",
    "select e.id from public.entes e join public.dependencias d using (id)",
    "select e.id from public.entes e left join (select 1 as id) q on true",
    "select e.id from (select 1 as id) e",
    "select e.id from (select 1 as id) as e",
    "select e.id from public.entes e, lateral (select 1) q",
    "select e.id from (values (1), (2)) as e(id)",
    "select e.id from unnest(array[1]) as e(id)",
    "select e.id from public.entes e window w as (partition by e.id)",
    "select e.id from public.entes e union (select 1)",
    "select e.id from public.entes e union all (select 1)",
    "(select e.id from public.entes e) union (select 2)",
    "select e.id from public.entes e where e.id = (select 1)",
    "select cast(e.id as numeric(10, 2)) from public.entes e",
    "select e.id::numeric(10, 2) from public.entes e",
    "select e.id::varchar(10) from public.entes e",
    "select e.nombre::character varying(10) from public.entes e",
    "select e.nombre from public.entes e where e.nombre like ('a')",
    "select coalesce(e.id, 1) from public.entes e",
    "select substring(e.nombre from 1 for (2)) from public.entes e",
    "select extract(year from now()) from public.entes e",
    "select e.id from public.entes e where e.id = (e.id)",
    "select array(select 1) from public.entes e",
    "select row(e.id, 1) from public.entes e",
    "select (e.id, 1) from public.entes e",
    "select e.id from public.entes e where (e.id) is not null",
    "select e.id from public.entes e where e.id is distinct from (1)",
    "select e.id from public.entes e where e.id is not distinct from (1)",
    "select e.id from public.entes e where e.nombre similar to ('a')",
    "select e.id from public.entes e for update of e nowait",
    "select string_agg(e.nombre, ',' order by e.id) from public.entes e",
    "select jsonb_build_object('a', e.id) from public.entes e",
    "select e.id from public.entes e tablesample system (10)",
    "with c as (select 1 as a) select a from c",
    "with c as materialized (select 1 as a) select a from c",
    "with c as not materialized (select 1 as a) select a from c",
    "with c(a, b) as (select 1, 2) select a from c",
    "with c as (select 1 as a), d as (select 2 as b) select a from c",
    "with recursive c(n) as (select 1 union all select n + 1 from c where n < 3) select n from c",
    "insert into public.entes (nombre) values ('a')",
    "insert into public.entes (nombre) values ('a'), ('b')",
    "insert into public.entes (nombre) select e.nombre from public.entes e",
    "insert into public.entes (nombre) select distinct on (e.id) e.nombre from public.entes e",
    "insert into public.entes as x (nombre) values ('a') on conflict (id) do nothing",
    "insert into public.entes (nombre) values ('a') on conflict (id) do update set nombre = 'x'",
    "insert into public.entes (nombre) values ('a') on conflict (id) do update set (nombre) = ('x')",
    "insert into public.entes (nombre) values ('a') on conflict (id) where (id > 0) do nothing",
    "insert into public.entes (nombre) values ('a') returning (id)",
    "insert into public.entes (nombre) (select 'a')",
    "update public.entes e set nombre = 'x' where e.id in (select 1)",
    "update public.entes e set (nombre) = ('x') where e.id = 1",
    "update public.entes e set (nombre, activo) = (select 'x', true) where e.id = 1",
    "update public.entes e set nombre = (select 'x') where e.id = 1",
    "update public.entes e set nombre = 'x' from public.dependencias d where (e.id = d.id)",
    "update public.entes e set nombre = 'x' where e.id = 1 returning (e.id)",
    "delete from public.entes e where e.id in (select 1)",
    "delete from public.entes e using public.dependencias d where (e.id = d.id)",
    "delete from public.entes e where e.id = 1 returning (e.id)",
    "with i as (insert into public.entes (nombre) values ('x') returning id) select id from i",
    "with d as (delete from public.entes where id = 1 returning id) select id from d",
    "select e.id from public.entes e where e.id in (select distinct on (d.id) d.id from public.dependencias d)",
    "select e.id from public.entes e cross join lateral (select distinct on (d.id) d.id from public.dependencias d) q",
    "select (select distinct on (d.id) d.id from public.dependencias d) from public.entes e",
    "select e.id from public.entes e where e.id = (select distinct on (d.id) d.id from public.dependencias d)",
    "select e.id from public.entes e order by e.id using <",
    "select e.id from public.entes e where e.id = all (select 1)",
    "select e.id from public.entes e where e.id = some (select 1)",
    "select e.nombre from public.entes e where e.nombre = any ($1)",
    "select e.id from public.entes e where e.id in ($1)",
    "select e.id from public.entes e where e.id = ($1)",
    "select e.id from public.entes e limit ($1)",
    "select e.id from public.entes e where e.id in (select unnest($1::bigint[]))",
    "select * from public.entes e where e.id = 1",
    "select e.* from public.entes e",
    "select e.id from public.entes e where e.id = 1 and (e.id = 2 or e.id = 3)",
    "select e.id from public.entes e where not (e.id = 1)",
    "select interval '1 day' from public.entes e",
    "select e.id from public.entes e where e.creado > now() - interval '1 day'",
    "select date_trunc('day', e.creado) from public.entes e",
    "select e.id from public.entes e where (e.id) in (1)",
    "select e.id from public.entes e fetch first row only",
    "select e.id from public.entes e window w as (order by e.id) ",
    "select sum(e.id) over w from public.entes e window w as (order by e.id)",
    "select e.id from public.entes e where e.id > 0 for update",
    "select e.id from public.entes e group by grouping sets ((e.id), ())",
    "select e.id from public.entes e group by rollup (e.id)",
    "select e.id from public.entes e group by cube (e.id)",
    "select e.id from public.entes e group by e.id, (e.nombre)",
    "select percentile_cont(0.5) within group (order by e.id) from public.entes e",
    "select e.id from public.entes e where e.nombre ~ ('a')",
    "select e.id from public.entes e where e.id = 1 or (e.id = 2)",
    "select e.id from public.entes e where e.id = coalesce((select 1), 2)",
]


async def test_diferencial_tras_cada_parentesis_de_las_sentencias_de_muestra(
    con_trampas_ruta_por_defecto: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Ronda 7 (validador de la ronda 6, bloqueante 1): el «)» de ``distinct on (...)`` no termina una expresión y
    ``like(1)`` justo detrás es una llamada. Para no depender de haber pensado en esa forma, aquí se toma cada «)» de
    las sentencias de muestra, se inserta ``palabra(argumento)`` justo detrás (con varios finales posibles, para que la
    sentencia resultante sea válida) y se exige: SI LA LISTA BLANCA DICE «PASA», POSTGRESQL NO EJECUTA LA TRAMPA. Con el
    ``search_path`` por defecto. Control positivo: el ataque ``distinct on (e.id) like(1)`` sí ejecuta la trampa."""
    con = con_trampas_ruta_por_defecto
    assert await _llamo_a_la_trampa(con, "select distinct on (e.id) like(1) from public.entes e")
    pueden, _ = await _palabras_por_categoria(con)
    argumentos = ("1", "true", "'a'", "e", "e.id")
    ejecutaron: list[str] = []
    combinaciones = pasan = 0
    for sentencia in SENTENCIAS_DE_MUESTRA:
        for cierre in re.finditer(r"\)", sentencia):
            posicion = cierre.end()
            finales = dict.fromkeys(
                [
                    sentencia[posicion:],
                    "",
                    " from public.entes e",
                    " as x from public.entes e",
                    " , 1 from public.entes e",
                    " rows only",
                    " where true",
                    " select 1",
                ]
            )
            for palabra in pueden:
                for argumento in argumentos:
                    for final in finales:
                        sql = f"{sentencia[:posicion]} {palabra}({argumento}){final}"
                        combinaciones += 1
                        if revisar_sql(sql):
                            continue
                        pasan += 1
                        if await _llamo_a_la_trampa(con, sql):
                            ejecutaron.append(sql)
    print(  # noqa: T201 - cifras para el informe de la ronda
        f"\nDIFERENCIAL C:{len(SENTENCIAS_DE_MUESTRA)} sentencias de muestra, una llamada tras cada «)» con"
        f" {len(pueden)} palabras x {len(argumentos)} argumentos x varios finales = {combinaciones} combinaciones;"
        f" pasan la lista blanca {pasan}; trampas ejecutadas {len(ejecutaron)}"
    )
    assert ejecutaron == [], f"PASAN la lista blanca y PostgreSQL ejecutó la trampa: {ejecutaron[:10]}"
    assert pasan > 1000, "casi nada pasa la lista blanca: la prueba no ejercita lo importante"
