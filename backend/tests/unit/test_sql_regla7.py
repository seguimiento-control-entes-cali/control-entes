"""B-22c, ronda 4: regla 7 de la lista blanca de SQL (notación de atributo), sin base de datos.

La notación de atributo ``x.nombre`` llama a la función ``nombre(x)`` cuando ``x`` no tiene esa columna, para CUALQUIER
función de un solo argumento y sin paréntesis. Las dos reglas de ``core/sql_permitido.py``:

1. un ``.`` solo puede ir tras una palabra (alias o esquema), nunca tras ``)``, ``]``, un parámetro, una cadena o un
   número (excepto ``.*``);
2. lo que sigue al punto es una columna conocida del esquema (``core/esquema_conocido.py``) o, con ``public.``, una
   tabla o vista conocida.

Estas pruebas fallan si se quita cualquiera de las dos (mutaciones comprobadas en ``docs/backend/DISENO_BACKEND.md``,
sección 13.3). La prueba contra PostgreSQL de TODAS las funciones de un argumento está en
``tests/integracion/test_sql_notacion_de_atributo.py``.
"""

from __future__ import annotations

import pytest

from control_entes.core import sql_permitido
from control_entes.core.esquema_conocido import COLUMNAS_CONOCIDAS, RELACIONES
from control_entes.core.sql_permitido import COLUMNAS_ADICIONALES, revisar_sql

PUNTO_TRAS_EXPRESION = [
    "select ($1::text).ts_stat",
    "select (t).ts_stat from public.entes t",
    "select (array[t])[1].ts_stat from public.entes t",
    "select $1.ts_stat",
    "select 'x'.ts_stat",
    "select 1 .ts_stat",
    "select (select 1).ts_stat",
    # aunque lo que sigue sea una columna CONOCIDA: sobre una expresión nunca se admite (regla 1)
    "select (t).nombre from public.entes t",
    "select ($1).nombre",
    "select (array[t])[1].nombre from public.entes t",
    "select 'x'.nombre",
]


@pytest.mark.parametrize("sql", PUNTO_TRAS_EXPRESION)
def test_un_punto_tras_una_expresion_se_rechaza_aunque_el_nombre_sea_una_columna(sql: str) -> None:
    problemas = revisar_sql(sql)
    assert any("sobre una expresión" in p for p in problemas), problemas


@pytest.mark.parametrize(
    "sql",
    [
        "select (e).* from public.entes e",
        "select e.* from public.entes e",
        "select (public.verificar_cadena_auditoria()).*",
        "select (select e from public.entes e limit 1).*",
    ],
)
def test_el_punto_asterisco_se_admite_tras_cualquier_cosa(sql: str) -> None:
    assert revisar_sql(sql) == []


def test_un_nombre_que_no_es_columna_se_rechaza_tras_un_alias() -> None:
    assert revisar_sql("select e.nombre from public.entes e") == []
    problemas = revisar_sql("select e.ts_stat from public.entes e")
    assert problemas
    assert any("columna o tabla conocida" in p for p in problemas)


def test_con_public_se_admiten_las_tablas_y_vistas_conocidas_y_nada_mas() -> None:
    assert revisar_sql("select 1 from public.entes") == []
    assert revisar_sql("select 1 from public.v_requerimientos") == []
    assert revisar_sql("select 1 from public.no_existe_esta_tabla")
    assert revisar_sql("select 1 from auth.users")  # otro esquema: ni siquiera una tabla conocida


def test_una_llamada_con_esquema_la_decide_la_regla_3_no_la_7() -> None:
    assert revisar_sql("select public.current_rol()") == []
    assert revisar_sql("select auth.uid()") == []
    assert any("función no permitida" in p for p in revisar_sql("select public.ts_stat($1)"))
    assert any("función no permitida" in p for p in revisar_sql("select e.ts_stat($1) from public.entes e"))


def test_cada_columna_conocida_se_admite_tras_un_alias_y_cada_relacion_tras_public() -> None:
    for columna in sorted(COLUMNAS_CONOCIDAS):
        assert revisar_sql(f"select t.{columna} from (select 1 as a) t") == [], columna  # noqa: S608 - lista del código
    for relacion in sorted(RELACIONES):
        assert revisar_sql(f"select 1 from public.{relacion}") == [], relacion  # noqa: S608 - lista del código


def test_una_columna_que_coincide_con_una_funcion_inmutable_se_admite() -> None:
    """``path`` y ``sha256`` son columnas conocidas y también funciones inmutables de ``pg_catalog``: se admiten
    (la prueba de integración comprueba que cualquier coincidencia es inocua)."""
    for nombre in ("path", "sha256"):
        assert nombre in COLUMNAS_CONOCIDAS
        assert revisar_sql(f"select t.{nombre} from public.entes t") == []  # noqa: S608


def test_las_columnas_de_subconsultas_fuera_del_esquema_se_rechazan_a_proposito() -> None:
    """Límite documentado: ``select t.cuantos from (select count(*) as cuantos ...) t`` pide agregar ``cuantos`` a
    ``COLUMNAS_ADICIONALES`` con revisión."""
    sql = "select t.cuantos from (select count(*) as cuantos from public.entes) t"
    assert "cuantos" not in COLUMNAS_CONOCIDAS
    assert revisar_sql(sql)


def test_columnas_adicionales_se_admiten_y_estan_vacias_por_defecto(monkeypatch: pytest.MonkeyPatch) -> None:
    assert not COLUMNAS_ADICIONALES
    sql = "select t.cuantos from (select count(*) as cuantos from public.entes) t"
    assert revisar_sql(sql)
    monkeypatch.setattr(sql_permitido, "_NOMBRES_TRAS_UN_PUNTO", COLUMNAS_CONOCIDAS | {"cuantos"})
    assert revisar_sql(sql) == []


def test_un_alias_con_el_nombre_de_una_funcion_peligrosa_no_cuela_el_nombre() -> None:
    """Quien define ``as ts_stat`` en una subconsulta NO hace que ``x.ts_stat`` se admita (el alias definido en la
    propia consulta no cuenta: ``x.ts_stat`` con ``x`` escalar llamaría a ``ts_stat(x)``)."""
    sql = "select x.ts_stat from unnest(array[$1::text]) x, (select 1 as ts_stat) y"
    assert revisar_sql(sql)


# ---------------------------------------------------------------------------------------------------------------------
# Ronda 5, O-5: cómo escribir las columnas calculadas (documentado en ``core/sql_permitido.py`` y DISENO §13.8)
# ---------------------------------------------------------------------------------------------------------------------
CALIFICADAS_SE_RECHAZAN = [
    "select x.cuantos from (select count(*) as cuantos from public.entes) x",
    "select s.vencidos from (select count(*) filter (where r.dias_restantes < 0) as vencidos"
    " from public.v_requerimientos r) s",
    "select e.id, u.ultimo from public.entes e left join lateral (select max(r.created_at) as ultimo"
    " from public.requerimientos r where r.ente_id = e.id) u on true",
    "select t.x from unnest($1::uuid[]) as t(x)",
    "select q.n from (select row_number() over (order by e.nombre) as n from public.entes e) q",
    "with c(ente, n) as (select ente_id, count(*) from public.requerimientos group by 1) select c.ente, c.n from c",
    "with a as (select ente_id, count(*) as n from public.requerimientos group by 1),"
    " b as (select ente_id, count(*) as n from public.requerimientos group by 1)"
    " select a.ente_id, a.n, b.n from a join b on b.ente_id = a.ente_id",
]
SIN_CALIFICAR_PASAN = [
    "select cuantos from (select count(*) as cuantos from public.entes) x",
    "select vencidos from (select count(*) filter (where r.dias_restantes < 0) as vencidos"
    " from public.v_requerimientos r) s",
    "select e.id, ultimo from public.entes e left join lateral (select max(r.created_at) as ultimo"
    " from public.requerimientos r where r.ente_id = e.id) u on true",
    "select x from unnest($1::uuid[]) as t(x)",
    "select n from (select row_number() over (order by e.nombre) as n from public.entes e) q",
    "with c(ente, n) as (select ente_id, count(*) from public.requerimientos group by 1) select ente, n from c",
    "with c as (select ente_id as ente, count(*) as n from public.requerimientos group by 1) select ente, n from c",
    # dos subconsultas con una cuenta cada una: nombres distintos en lugar de a.n y b.n
    "with a as (select ente_id, count(*) as n_a from public.requerimientos group by 1),"
    " b as (select ente_id, count(*) as n_b from public.requerimientos group by 1)"
    " select a.ente_id, n_a, n_b from a join b on b.ente_id = a.ente_id",
    # las columnas del esquema y las de una función de public sí se califican
    "select e.id, e.nombre, s.ok from public.entes e, public.verificar_cadena_auditoria() s",
]


@pytest.mark.parametrize("sql", CALIFICADAS_SE_RECHAZAN)
def test_calificar_una_columna_calculada_se_rechaza_a_proposito(sql: str) -> None:
    assert any("columna o tabla conocida" in p for p in revisar_sql(sql)), revisar_sql(sql)


@pytest.mark.parametrize("sql", SIN_CALIFICAR_PASAN)
def test_la_columna_calculada_sin_calificar_pasa(sql: str) -> None:
    assert revisar_sql(sql) == []


def test_un_nombre_sin_alias_nunca_es_una_llamada() -> None:
    """Sin punto no hay notación de atributo: ``select ts_stat from t`` es una columna (o un error), no la función."""
    assert revisar_sql("select ts_stat from public.entes") == []
    assert revisar_sql("select ts_stat($1)")  # con paréntesis sí se revisa
