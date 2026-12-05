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
    PALABRAS_DE_POSTGRESQL,
    PALABRAS_DE_TIPO,
    PALABRAS_DE_UNION,
    PALABRAS_DE_VALOR,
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
# Huellas de las listas largas (PostgreSQL 17: 491 palabras de ``pg_get_keywords()``, de las cuales 37 son valores o
# tipos): la prueba contra PostgreSQL las compara con el catálogo del servidor; esta solo avisa si cambian sin que se
# haya tocado esa prueba.
HUELLA_PALABRAS_DE_POSTGRESQL = "e1e172974c94dd9cd45118eb7269cd2eea999d2eab7c413f1253d90707c954e8"
CUANTAS_PALABRAS_DE_POSTGRESQL = 491
HUELLA_NO_TERMINAN = "b1f916ca7dbf28f85f5b7ba9c0eba84d75f0a7eb401920e47d9a32b37d49c70e"
CUANTAS_NO_TERMINAN = 454


def test_las_listas_de_palabras_con_parentesis_estan_congeladas() -> None:
    assert PALABRAS_CON_PARENTESIS == SIEMPRE_CON_PARENTESIS
    assert PALABRAS_CON_PARENTESIS_EN_CONTEXTO == SOLO_EN_CONTEXTO
    assert frozenset(CONTEXTOS_DE_SINTAXIS) == SOLO_EN_CONTEXTO


def test_ninguna_palabra_esta_en_las_dos_listas_ni_en_las_que_se_quitaron() -> None:
    assert PALABRAS_CON_PARENTESIS.isdisjoint(PALABRAS_CON_PARENTESIS_EN_CONTEXTO)
    assert (PALABRAS_CON_PARENTESIS | PALABRAS_CON_PARENTESIS_EN_CONTEXTO).isdisjoint(SIN_NINGUN_LUGAR)
    assert not {"ts_stat", "query_to_xml", "set_config", "pg_sleep", "lo_create"} & (
        PALABRAS_CON_PARENTESIS | PALABRAS_CON_PARENTESIS_EN_CONTEXTO
    )


def test_la_lista_larga_de_palabras_que_no_terminan_una_expresion_no_cambio() -> None:
    assert len(PALABRAS_DE_POSTGRESQL) == CUANTAS_PALABRAS_DE_POSTGRESQL
    huella = hashlib.sha256("\n".join(sorted(PALABRAS_DE_POSTGRESQL)).encode()).hexdigest()
    assert huella == HUELLA_PALABRAS_DE_POSTGRESQL, (
        "la lista de palabras de PostgreSQL cambió: revise la prueba contra PostgreSQL y actualice la huella"
    )
    assert PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION == PALABRAS_DE_POSTGRESQL - PALABRAS_DE_VALOR - PALABRAS_DE_TIPO
    assert PALABRAS_DE_VALOR | PALABRAS_DE_TIPO <= PALABRAS_DE_POSTGRESQL
    palabras = sorted(PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION)
    assert len(palabras) == CUANTAS_NO_TERMINAN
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


# ---------------------------------------------------------------------------------------------------------------------
# 5. Ronda 6 (validador de la ronda 5): palabras no reservadas, conflict, into y caracteres que no son ASCII
# ---------------------------------------------------------------------------------------------------------------------
ATAQUES_DEL_VALIDADOR_RONDA_5 = [
    "select e.nombre from public.entes e fetch first like($1, $2) rows only",
    "select e.nombre from public.entes e fetch next join(1) rows only",
    "select e.nombre from public.entes e fetch first ilike(1) rows only",
    "select e.nombre from public.entes e join public.dependencias d on conflict(e.id)",
]


@pytest.mark.parametrize("sql", ATAQUES_DEL_VALIDADOR_RONDA_5)
def test_los_cuatro_ataques_del_validador_de_la_ronda_5_se_rechazan(sql: str) -> None:
    assert revisar_sql(sql), f"PASA la lista blanca: {sql!r}"


def test_ninguna_palabra_de_postgresql_termina_una_expresion_salvo_valores_tipos_y_nombres_calificados() -> None:
    """La causa de la ronda 5: ``first`` y ``next`` (no reservadas) parecían el nombre de una columna y dejaban pasar
    ``like(`` y ``join(``. Ahora lo anterior a ``like (`` / ``join (`` no puede ser NINGUNA palabra de PostgreSQL (de las
    cuatro categorías), salvo un valor o un tipo."""
    for palabra in sorted(PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION):
        if palabra == "as":
            continue  # ``as like(1)``: alias con lista de columnas (``from t as like(a)``), nunca una llamada
        for operador in ("like", "ilike", "join"):
            if operador == "join" and palabra in PALABRAS_DE_UNION:
                continue  # ``cross join (...)``, ``left join (...)``: la unión misma
            if operador != "join" and palabra == "not":
                continue  # ``e not like (1)``: el operador (tras una expresión; ``fetch not like(1)`` sí se rechaza)
            sql = f"select e.nombre from public.entes e {palabra} {operador}(1)"
            assert revisar_sql(sql), f"PASA la lista blanca: {sql!r}"
            sql = f"select e.nombre from public.entes e fetch {palabra} {operador}(1) rows only"
            assert revisar_sql(sql), f"PASA la lista blanca: {sql!r}"


def test_los_valores_y_los_tipos_si_terminan_una_expresion() -> None:
    for palabra in sorted(PALABRAS_DE_VALOR):
        assert revisar_sql(f"select 1 where {palabra} like ('a')") == [], palabra
    for palabra in sorted(PALABRAS_DE_TIPO):
        assert revisar_sql(f"select 1 where {palabra} like ('a')") == [], palabra


def test_un_nombre_calificado_o_un_tipo_con_dos_puntos_terminan_una_expresion_aunque_sean_palabras() -> None:
    assert revisar_sql("select e.id from public.entes e where e.nombre like ($1)") == []
    assert revisar_sql("select e.id from public.entes e where e.nombre::text like ($1)") == []
    # un nombre calificado cuya segunda parte es una palabra de PostgreSQL (columna conocida ``path``)
    assert revisar_sql("select c.id from public.archivo_documentos c where c.path like ($1)") == []
    # sin calificar, una palabra de PostgreSQL no cuenta (falsa alarma aceptada: se califica con el alias)
    assert revisar_sql("select c.id from public.archivo_documentos c where path like ($1)")


def test_un_alias_o_una_columna_que_no_son_palabras_de_postgresql_siguen_valiendo() -> None:
    assert revisar_sql("select e.id from public.entes e where nombre like ($1)") == []
    assert (
        revisar_sql("select e.id from public.entes e left join (select 1 as a) y on true join (select 2) z on true")
        == []
    )


@pytest.mark.parametrize(
    "sql",
    [
        # el ``on`` es la condición de una unión: ``conflict(x)`` es una LLAMADA
        "select e.nombre from public.entes e join public.dependencias d on conflict(e.id)",
        "select e.nombre from public.entes e left join public.dependencias d on conflict(e.id)",
        "insert into public.entes (nombre) select e.nombre from public.entes e join public.dependencias d on conflict(e.id)",
        "insert into public.entes (nombre) select e.nombre from public.entes e join public.dependencias d"
        " on true on conflict (id) do nothing",  # con join antes del on: por prudencia se rechaza
        "update public.entes e set nombre = 'x' from public.dependencias d join public.dependencias f on conflict(d.id)",
        "delete from public.entes e using public.dependencias d join public.dependencias f on conflict(d.id)",
        # sin insert, o con el on fuera del insert
        "select 1 on conflict (id)",
        "select e.nombre from public.entes e where e.id = 1 on conflict(e.id)",
        "with c as (insert into public.entes (nombre) values ('x') returning id) select 1 from c join c d on conflict(1)",
        "insert into public.entes (nombre) select 1 from (select 1 from public.entes e join public.dependencias d"
        " on conflict(e.id)) q",
        "insert into public.entes (nombre) values ('x') using conflict(1)",
        "insert into public.entes (nombre) values ((select 1 from public.entes e join public.dependencias d"
        " on conflict(e.id)))",
        # ``insert`` como alias no es un insert
        "select e.nombre from public.entes e join (select 1) insert on conflict(1)",
    ],
)
def test_conflict_solo_vale_en_el_on_conflict_de_un_insert(sql: str) -> None:
    assert revisar_sql(sql), f"PASA la lista blanca: {sql!r}"


@pytest.mark.parametrize(
    "sql",
    [
        "insert into public.config (id) values ($1) on conflict (id) do nothing",
        "insert into public.config (id) values ($1) on conflict (id) do update set (dias_rojo) = row($2)",
        "insert into public.config (id) select 1 on conflict (id) do nothing",
        "with c as (select 1) insert into public.config (id) select 1 on conflict (id) do nothing",
        "with ins as (insert into public.config (id) values ($1) on conflict (id) do nothing returning id) select id from ins",
        "with c as (select 1 from public.entes e join public.dependencias d on true)"
        " insert into public.config (id) select 1 on conflict (id) do nothing",
        "insert into public.config (id) select a from (select 1 as a from public.entes e join public.dependencias d"
        " on true) q on conflict (id) do nothing",
    ],
)
def test_el_on_conflict_de_un_insert_sigue_pasando(sql: str) -> None:
    assert revisar_sql(sql) == [], sql


@pytest.mark.parametrize(
    "sql",
    [
        "select e.nombre insert into zzz from public.entes e",
        "select 1 as insert into zzz",
        "select (1) insert into zzz",
        "with x as (select 1 insert into y) select 1",
        "select e.nombre from public.entes e where e.id in (select 1 insert into y)",
        "select 1 union select 2 insert into zzz",
        "update public.entes set nombre = 'x' insert into zzz",
        "select e.nombre into zzz from public.entes e",
        "select e.nombre from public.entes e insert into zzz",
    ],
)
def test_select_into_con_insert_como_alias_se_rechaza(sql: str) -> None:
    assert any("into" in p for p in revisar_sql(sql)), (sql, revisar_sql(sql))


@pytest.mark.parametrize(
    "sql",
    [
        "insert into public.entes (nombre) values ($1)",
        "insert into public.entes (nombre) select 'x'",
        "with c as (select 1 as a) insert into public.entes (nombre) select a::text from c",
        "with c as (select 1), d as materialized (select 2) insert into public.entes (nombre) select 'x'",
        "with i as (insert into public.entes (nombre) values ($1) returning id) select id from i",
        "with recursive c(n) as (select 1) insert into public.entes (nombre) select n::text from c",
    ],
)
def test_el_insert_into_legitimo_sigue_pasando(sql: str) -> None:
    assert revisar_sql(sql) == [], sql


def test_el_signo_kelvin_y_cualquier_caracter_no_ascii_en_un_identificador_se_rechazan() -> None:
    """Python pasa el signo Kelvin (U+212A) a ``k`` con ``.lower()``; PostgreSQL lo deja como otra letra. ``t.oK`` pasaba
    la regla 7 como la columna conocida ``ok`` y PostgreSQL llamaba a la función ``"oK"(t)``."""
    kelvin = chr(0x212A)  # signo Kelvin
    assert "o" + kelvin.lower() == "ok"  # el motivo del hueco
    assert revisar_sql("select t.ok from public.entes t") == []
    problemas = revisar_sql(f"select t.o{kelvin} from public.entes t")
    assert any("ASCII" in p for p in problemas), problemas
    for sql in (
        f"select {kelvin} from public.entes",
        "select e.nombré from public.entes e",
        "select e.id from public.entés e",
        "select e.id from public.entes e where e.id = 1 and ñ like ($1)",
        f"select {chr(0x130)} from public.entes",
    ):
        assert any("ASCII" in p for p in revisar_sql(sql)), sql
    # dentro de una cadena y de un comentario los caracteres no ASCII siguen valiendo (no son identificadores)
    assert revisar_sql("select e.id from public.entes e where e.nombre = 'Ñandú'") == []
    assert revisar_sql("select e.id from public.entes e -- comentario con ñ") == []
    assert revisar_sql("select e.id from public.entes e /* ñ */ where e.activo") == []


def test_todo_caracter_que_python_pasa_a_ascii_con_lower_esta_cubierto() -> None:
    """Se recorre todo Unicode: los caracteres que no son ASCII y cuyo ``lower()`` sí lo es (hoy solo el signo Kelvin)
    deben dejar el identificador rechazado."""
    import sys

    raros = [chr(c) for c in range(0x80, sys.maxunicode + 1) if chr(c).lower().isascii()]
    assert chr(0x212A) in raros
    for c in raros:
        assert revisar_sql(f"select t.o{c} from public.entes t"), hex(ord(c))


# ---------------------------------------------------------------------------------------------------------------------
# Ronda 7 (validador de la ronda 6): ``select distinct on (lista) like(1)``. El «)» de ``distinct on (...)`` no termina
# una expresión: lo que sigue es la lista del ``select`` y ``like(1)`` es una LLAMADA a la función.
# ---------------------------------------------------------------------------------------------------------------------
ATAQUES_TRAS_DISTINCT_ON = [
    # la tabla del informe del validador de la ronda 6 (validacion-pr78-ronda6.md, «Bloqueante 1»), una por una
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
    "select distinct on (e.id) like($1, $2) from public.entes e",
    # variantes: con la fila como argumento, en una lista con otra columna antes, tras otro paréntesis, con comentarios
    "select distinct on (e.id) like(e) from public.entes e",
    "select distinct on (e.id) -- c\n like(1) from public.entes e",
    "select distinct on (e.id) like(1), e.nombre from public.entes e",
    "select e.id from public.entes e union select distinct on (e.id) like(1) from public.entes e",
    "select distinct on (e.id) not ilike(true) from public.entes e",
    "select distinct on (e.id) filter (1) from public.entes e",
]


@pytest.mark.parametrize("sql", ATAQUES_TRAS_DISTINCT_ON)
def test_una_llamada_tras_el_parentesis_de_distinct_on_se_rechaza(sql: str) -> None:
    assert revisar_sql(sql), f"PASA la lista blanca: {sql!r}"


@pytest.mark.parametrize(
    "sql",
    [
        "select distinct on (e.id) e.nombre from public.entes e",
        "select distinct on (e.id, e.nombre) e.id, e.nombre from public.entes e order by e.id",
        "select distinct on (e.id) e.nombre like ($1) as x from public.entes e",
        "select distinct on (e.id) count(*) filter (where e.id > 0) as n from public.entes e group by e.id",
        "select distinct on (e.id) e.id from public.entes e where e.id in (1, 2) and e.nombre like ($1)",
        "select distinct on (e.id) (e.id) from public.entes e",
        "insert into public.entes (nombre) select distinct on (e.id) e.nombre from public.entes e",
    ],
)
def test_distinct_on_legitimo_sigue_pasando(sql: str) -> None:
    assert revisar_sql(sql) == [], (sql, revisar_sql(sql))


def test_el_parentesis_de_distinct_on_no_termina_una_expresion_y_los_demas_si() -> None:
    from control_entes.core.sql_permitido import _termina_una_expresion

    def cierre(sql: str) -> bool:
        tokens = tokenizar(sql)
        k = max(i for i, t in enumerate(tokens) if t.valor == ")")
        return _termina_una_expresion(tokens, k)

    assert not cierre("select distinct on (e.id)")
    assert not cierre("select distinct on ((e.id))")
    assert not cierre("select distinct /* c */ on /* c */ (e.id, e.nombre)")
    assert not cierre("select e.id)")  # un «)» sin su «(» se rechaza ante la duda
    assert cierre("select (e.id)")
    assert cierre("select count(*)")
    assert cierre("select e.id from public.entes e where e.id in (1)")
    assert cierre("select distinct (e.id)")  # ``distinct (e.id)``: agrupa una expresión, no es ``distinct on``
    assert cierre("select on (e.id)")  # ``on`` sin ``distinct`` delante: no es la cláusula
