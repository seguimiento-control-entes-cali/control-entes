"""B-22d, ronda 5 (observaciones O-1 y O-5 del validador de la ronda 4): las palabras de sintaxis con paréntesis.

La regla 3 de ``core/sql_permitido.py`` mira toda llamada ``nombre(``. Antes eximía 11 palabras de sintaxis
(``by``, ``conflict``, ``filter``, ``ilike``, ``is``, ``join``, ``like``, ``materialized``, ``over``, ``partition``,
``set``) en CUALQUIER lugar, pero PostgreSQL admite todas como nombre de función: ``select like('a', 'a')`` pasaba la
lista blanca y llamaba a ``pg_catalog.like(text, text)`` (existe, es inmutable) y también habría llamado a una función
propia o de una extensión con ese nombre (p. ej. ``is`` de pgTAP, por verificar en Supabase).

Ahora hay dos grupos: las palabras que PostgreSQL no admite como función (valen en cualquier lugar) y las que sí
(solo valen en su lugar de la sintaxis: ``CONTEXTOS_DE_SINTAXIS``). Estas pruebas, sin base de datos:

1. CONGELAN las listas (si alguien agrega una palabra, p. ej. ``ts_stat``, la prueba falla y obliga a revisar);
2. siembran el ataque ``palabra(...)`` en 15 posiciones donde es una llamada, para las 12 palabras;
3. comprueban que la forma de sintaxis legítima de cada palabra sigue pasando (sin falsas alarmas);
4. cubren las listas de columnas de una CTE (``with c(a, b) as (...)``), ``overlaps (`` y ``collation for (``.

La prueba contra PostgreSQL (palabras y funciones reales) está en ``tests/integracion/test_sql_palabras_en_bd.py``.
"""

from __future__ import annotations

import hashlib

import pytest

from control_entes.core import sql_permitido
from control_entes.core.sql_permitido import (
    CONTEXTOS_DE_SINTAXIS,
    PALABRAS_CON_PARENTESIS,
    PALABRAS_CON_PARENTESIS_EN_CONTEXTO,
    PALABRAS_DE_CLAUSULA_NO_RESERVADAS,
    PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION,
    revisar_sql,
    tokenizar,
)

# ---------------------------------------------------------------------------------------------------------------------
# 1. Listas congeladas (mutación M12 del validador: agregar «ts_stat» a la lista debe fallar aquí)
# ---------------------------------------------------------------------------------------------------------------------
# fmt: off
SIEMPRE_CON_PARENTESIS = frozenset(
    {
        "select", "from", "where", "and", "or", "not", "in", "exists", "any", "all", "some", "values", "on", "using",
        "group", "having", "returning", "lateral", "case", "when", "then", "else", "between", "distinct", "union",
        "intersect", "except", "limit", "offset", "with", "array", "row", "order", "as", "for",
    }
)
# fmt: on
SOLO_EN_CONTEXTO = frozenset(
    {"by", "conflict", "filter", "ilike", "join", "like", "materialized", "over", "overlaps", "set"}
)
# Las dos que se quitaron de la lista: no hay forma de sintaxis permitida con ellas seguidas de «(»
SIN_NINGUN_LUGAR = frozenset({"is", "partition"})
# fmt: off
CLAUSULA_NO_RESERVADA = frozenset(
    {
        "by", "conflict", "escape", "filter", "groups", "materialized", "nothing", "ordinality", "over", "partition",
        "range", "recursive", "rows", "set", "share", "update", "within", "zone",
    }
)
# fmt: on
# Huella de la lista larga (127 palabras de PostgreSQL 17 + las 18 de arriba): la prueba contra PostgreSQL la compara
# con ``pg_get_keywords()``; esta solo avisa si cambia sin que se haya tocado esa prueba.
HUELLA_NO_TERMINAN = "06c567d6b1be8020c4edaf84952435562ba4783f15ebfb683d5eaa981b2047d7"
CUANTAS_NO_TERMINAN = 145


def test_las_listas_de_palabras_con_parentesis_estan_congeladas() -> None:
    assert PALABRAS_CON_PARENTESIS == SIEMPRE_CON_PARENTESIS
    assert PALABRAS_CON_PARENTESIS_EN_CONTEXTO == SOLO_EN_CONTEXTO
    assert frozenset(CONTEXTOS_DE_SINTAXIS) == SOLO_EN_CONTEXTO
    assert PALABRAS_DE_CLAUSULA_NO_RESERVADAS == CLAUSULA_NO_RESERVADA


def test_ninguna_palabra_esta_en_las_dos_listas_ni_en_las_que_se_quitaron() -> None:
    assert PALABRAS_CON_PARENTESIS.isdisjoint(PALABRAS_CON_PARENTESIS_EN_CONTEXTO)
    assert (PALABRAS_CON_PARENTESIS | PALABRAS_CON_PARENTESIS_EN_CONTEXTO).isdisjoint(SIN_NINGUN_LUGAR)
    assert not {"ts_stat", "query_to_xml", "set_config", "pg_sleep", "lo_create"} & (
        PALABRAS_CON_PARENTESIS | PALABRAS_CON_PARENTESIS_EN_CONTEXTO
    )


def test_la_lista_larga_de_palabras_que_no_terminan_una_expresion_no_cambio() -> None:
    palabras = sorted(PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION)
    assert len(palabras) == CUANTAS_NO_TERMINAN
    assert PALABRAS_DE_CLAUSULA_NO_RESERVADAS <= PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION
    digest = hashlib.sha256("\n".join(palabras).encode()).hexdigest()
    assert digest == HUELLA_NO_TERMINAN, "la lista cambió: revise la prueba contra PostgreSQL y actualice la huella"


@pytest.mark.parametrize("palabra", ["ts_stat", "query_to_xml"])
def test_agregar_una_funcion_a_la_lista_de_sintaxis_hace_fallar_las_pruebas(
    palabra: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Mutación M12 del validador, vuelta una prueba: con ``ts_stat`` agregada a la lista, la lista congelada se rompe
    Y la llamada ``ts_stat(...)`` deja de rechazarse (la segunda comprobación es la consecuencia que interesa)."""
    monkeypatch.setattr(sql_permitido, "PALABRAS_CON_PARENTESIS", PALABRAS_CON_PARENTESIS | {palabra})
    assert sql_permitido.PALABRAS_CON_PARENTESIS != SIEMPRE_CON_PARENTESIS  # lo que detecta la prueba congelada
    assert revisar_sql(f"select {palabra}($1)") == []  # el daño que haría la mutación


# ---------------------------------------------------------------------------------------------------------------------
# 2. Ataques sembrados: «palabra(...)» como llamada a función, en 15 posiciones
# ---------------------------------------------------------------------------------------------------------------------
PALABRAS_QUE_SON_FUNCION_EN_POSTGRESQL = [
    "by",
    "conflict",
    "filter",
    "ilike",
    "is",
    "join",
    "like",
    "materialized",
    "over",
    "overlaps",
    "partition",
    "set",
]
POSICIONES_DE_LLAMADA = [
    "select {w}(1)",
    "select 1 where {w}(1)",
    "select 1 where true and {w}(1)",
    "select 1 where true or {w}(1)",
    "select 1, {w}(1)",
    "select (1 + {w}(1))",
    "select 1 = {w}(1)",
    "select * from {w}(1)",
    "select coalesce({w}(1), 2)",
    "select not {w}(1)",
    "select case when {w}(1) then 1 end",
    "select x from public.entes order by {w}(1)",
    "update public.entes set nombre = {w}(1)",
    "select 1 from public.entes where id = any(array[1]) or {w}(1)",
    "select a at time zone {w}(1) from public.entes",
]


@pytest.mark.parametrize("posicion", POSICIONES_DE_LLAMADA)
@pytest.mark.parametrize("palabra", PALABRAS_QUE_SON_FUNCION_EN_POSTGRESQL)
def test_una_palabra_de_sintaxis_usada_como_llamada_se_rechaza(palabra: str, posicion: str) -> None:
    sql = posicion.format(w=palabra)
    problemas = revisar_sql(sql)
    assert problemas, f"PASA la lista blanca: {sql!r}"
    assert any(palabra in p.lower() for p in problemas), problemas


@pytest.mark.parametrize("palabra", PALABRAS_QUE_SON_FUNCION_EN_POSTGRESQL)
def test_la_llamada_con_esquema_no_cambia_nada(palabra: str) -> None:
    assert revisar_sql(f"select public.{palabra}(1)")
    assert revisar_sql(f"select pg_catalog.{palabra}('a', 'a')")


def test_la_llamada_con_los_argumentos_de_la_funcion_like_de_postgresql_se_rechaza() -> None:
    """El caso del validador (A29): ``like(text, text)`` existe en ``pg_catalog`` y devuelve ``true``."""
    for sql in (
        "select like('a', 'a')",
        "SELECT LIKE('a','a')",
        "select\nlike\n('a', 'a')",
        "select like/**/('a','a')",
    ):
        assert revisar_sql(sql), sql


# ---------------------------------------------------------------------------------------------------------------------
# 3. La sintaxis legítima de cada palabra sigue pasando
# ---------------------------------------------------------------------------------------------------------------------
FORMAS_LEGITIMAS = [
    # over / filter (tras «)»)
    "select count(*) over (order by e.id) from public.entes e",
    "select row_number() over (partition by e.tipo order by e.id) from public.entes e",
    "select count(*) filter (where e.activo) from public.entes e",
    "select count(*) filter (where e.activo) over (partition by e.tipo) from public.entes e",
    # by
    "select e.tipo, count(*) from public.entes e group by (e.tipo)",
    "select e.id from public.entes e order by (e.id)",
    "select string_agg(e.sigla, ',' order by e.sigla) from public.entes e",
    # conflict
    "insert into public.config (id) values ($1) on conflict (id) do nothing",
    # materialized
    "with c as materialized (select 1 as a) select a from c",
    "with c as not materialized (select 1 as a) select a from c",
    # join
    "select e.id from public.entes e join (select 1 as a) y on true",
    "select e.id from public.entes e left join (select 1 as a) y on true",
    "select e.id from public.entes e left outer join (select 1 as a) y on true",
    "select e.id from public.entes e cross join (select 1 as a) y",
    "select e.id from public.entes as e join (select 1 as a) y on true",
    "select a from (select 1 as a) y join (select 2 as b) z on true",
    "select 1 from public.entes join (select 1 as a) y on true",
    "select 1 from public.entes e join lateral (select 1 as a) y on true",
    # like / ilike (operador)
    "select e.id from public.entes e where e.nombre like ($1 || '%')",
    "select e.id from public.entes e where e.nombre not like ($1 || '%')",
    "select e.id from public.entes e where e.nombre ilike ($1)",
    "select e.id from public.entes e where e.nombre not ilike ($1)",
    "select e.id from public.entes e where e.nombre::text like ($1)",
    "select e.id from public.entes e where lower(e.nombre) like ($1)",
    "select e.id from public.entes e where e.nombre like ($1) and e.sigla ilike ($2)",
    "select 'x' like ($1), $1 like ('x'), (select 'a'::text) like ('x')",
    # set (multicolumna)
    "update public.entes e set (nombre, sigla) = ($1, $2) where e.id = $3",
    "update public.entes set (nombre, sigla) = ($1, $2)",
    "update only public.entes as e set (nombre, sigla) = ($1, $2)",
    "update public.entes as e set (nombre, sigla) = (select 'a', 'b') where e.id = $1",
    "insert into public.config (id) values ($1) on conflict (id) do update set (dias_rojo) = row($2)",
    # overlaps y collation for
    "select (now(), now()) overlaps (now(), now())",
    "select (now(), interval '1 day') overlaps (now(), now())",
    "select collation for ('a')",
    "select substring('abc' from 1 for (1 + 1))",
]


@pytest.mark.parametrize("sql", FORMAS_LEGITIMAS)
def test_la_forma_legitima_de_cada_palabra_pasa(sql: str) -> None:
    assert revisar_sql(sql) == []


def test_cada_palabra_de_contexto_tiene_una_forma_legitima_en_la_lista() -> None:
    usadas = {t.valor.lower() for sql in FORMAS_LEGITIMAS for t in tokenizar(sql) if t.tipo == "palabra"}
    assert usadas >= SOLO_EN_CONTEXTO, sorted(SOLO_EN_CONTEXTO - usadas)


def test_cada_palabra_de_contexto_acepta_su_lugar_y_rechaza_los_demas() -> None:
    """Una prueba directa de cada función de contexto sobre las listas de componentes."""
    for palabra, contexto in CONTEXTOS_DE_SINTAXIS.items():
        tokens = tokenizar(f"select {palabra} (1)")
        assert contexto(tokens, 1) is False, palabra  # tras «select» ninguna es válida


def test_not_like_exige_una_expresion_antes_del_not() -> None:
    assert revisar_sql("select a from public.entes where nombre not like ($1)") == []
    assert revisar_sql("select not like('a', 'a')")
    assert revisar_sql("select 1 where true and not like('a', 'a')")
    assert revisar_sql("select 1 where not like('a', 'a')")


def test_like_tras_una_palabra_de_clausula_o_reservada_es_una_llamada() -> None:
    for antes in (
        "select",
        "where",
        "and",
        "or",
        "then",
        "else",
        "when",
        "by",
        "from",
        "distinct",
        "all",
        "on",
        "zone",
    ):
        assert revisar_sql(f"select 1 {antes} like('a', 'a')"), antes


def test_like_tras_un_valor_o_un_tipo_es_el_operador() -> None:
    for antes in ("null", "true", "current_user", "end"):
        assert revisar_sql(f"select 1 where {antes} like ('a')") == [], antes
    assert revisar_sql("select 1 where x::varchar like ('a')") == []


def test_join_exige_una_palabra_de_union_un_nombre_o_un_parentesis_antes() -> None:
    assert revisar_sql("select * from public.entes e inner join (select 1) y on true") == []
    assert revisar_sql("select * from public.entes e natural join (select 1) y") == []
    for antes in ("select", "from", "where", "and", "on", ","):
        assert revisar_sql(f"select 1 {antes} join(1)"), antes


def test_set_exige_la_forma_update_tabla_alias_set() -> None:
    assert revisar_sql("update public.entes e set (nombre) = ($1)") == []
    # fuera de un update o con algo más entre el update y el set
    assert revisar_sql("select set(1)")
    assert revisar_sql("update public.entes e set nombre = $1, set(1)")
    assert revisar_sql("update public.entes e set nombre = set(1)")
    assert revisar_sql("update public.entes where set(1)")
    assert revisar_sql("with u as (update public.entes set nombre = $1 returning id) select set(1)")
    assert revisar_sql("update public.entes e set nombre = now() at time zone set(1)")
    assert revisar_sql("update select set (nombre) = ($1)")  # «select» no es el nombre de una tabla


def test_by_exige_group_order_o_partition() -> None:
    assert revisar_sql("select by(1)")
    assert revisar_sql("select 1 order by by(1)")
    assert revisar_sql("select 1 where by(1)")
    assert revisar_sql("select 1 from public.entes group by (id)") == []


# ---------------------------------------------------------------------------------------------------------------------
# 4. O-5: lista de columnas de una CTE, overlaps y collation for
# ---------------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "sql",
    [
        "with c(ente, n) as (select ente_id, count(*) from public.requerimientos group by 1) select ente, n from c",
        "with c (a) as (select 1) select a from c",
        "with recursive c(n) as (select 1) select n from c",
        "with a as (select 1), c(x, y) as (select 1, 2) select x, y from c",
        "with a(x) as (select 1), c(y) as (select 2) select x, y from a, c",
        "with c(a) as materialized (select 1) select a from c",
        "with c(a) as (select 1) select * from c;",
    ],
)
def test_la_lista_de_columnas_de_una_cte_no_es_una_llamada(sql: str) -> None:
    assert revisar_sql(sql) == []


@pytest.mark.parametrize(
    "sql",
    [
        # función en FROM con lista de definición de columnas (no es una CTE: va tras el select principal)
        "with a as (select 1) select * from f(x) as (a int)",
        "with a as (select 1) select * from public.entes e, f(x) as (a int)",
        # llamada con alias en la lista de salida
        "with a as (select 1) select 1, f(x) as y",
        # tras la consulta principal, con solo nombres como argumentos (la forma exacta de una CTE, pero sin serlo)
        "with a as (select 1) select x, f(y) as z",
        "with a as (select 1) select x, ts_stat(y) as z",
        "with a as (select 1) select x, current_setting(y) as z from a",
        "with a as (select 1) insert into public.config (id) values (1) returning id, f(y) as z",
        # sin «with» al principio
        "select * from f(x) as (a int)",
        "select 1, f(x) as (a)",
        # argumentos que no son solo nombres: es una llamada con valores
        "with f(1) as (select 1) select 1",
        "with f(a, 1) as (select 1) select 1",
        "with f(a.b) as (select 1) select 1",
        "with f(a,) as (select 1) select 1",
        "with f() as (select 1) select 1",
        "with f(a b) as (select 1) select 1",
        # sin «as» después del paréntesis
        "with f(a) select 1",
        "with f(a) (select 1) select 1",
        # la CTE va después de la consulta principal
        "with a as (select 1) select 1 from t, f(a) as (b)",
        "with a as (select 1) select f(a) as b",
    ],
)
def test_una_llamada_con_aspecto_de_cte_se_sigue_rechazando(sql: str) -> None:
    assert any("función no permitida" in p for p in revisar_sql(sql)), (sql, revisar_sql(sql))


def test_una_cte_con_el_nombre_de_una_funcion_peligrosa_solo_la_declara() -> None:
    """``with ts_stat(x) as (select 'a')`` DECLARA una CTE llamada ``ts_stat``; no llama a nada. El uso posterior de
    ``ts_stat(...)`` en otra parte de la consulta sigue rechazándose."""
    assert revisar_sql("with ts_stat(x) as (select 'a') select x from ts_stat") == []
    assert revisar_sql("with ts_stat(x) as (select 'a') select ts_stat($1)")


def test_overlaps_solo_como_operador_de_filas() -> None:
    assert revisar_sql("select (now(), now()) overlaps (now(), now())") == []
    assert revisar_sql("select overlaps(now(), now(), now(), now())")
    assert revisar_sql("select 1 where overlaps(now(), now(), now(), now())")


def test_collation_for_y_for_con_parentesis() -> None:
    assert revisar_sql("select collation for ('a')") == []
    assert revisar_sql("select overlay('abc' placing 'x' from 2 for (1))") == []
    assert revisar_sql("select for(1)") == []  # sintaxis inválida en PostgreSQL (palabra reservada), no es una llamada
