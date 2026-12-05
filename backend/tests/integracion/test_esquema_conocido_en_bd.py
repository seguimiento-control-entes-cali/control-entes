"""B-22c, ronda 4: ``core/esquema_conocido.py`` coincide con el esquema REALMENTE instalado en PostgreSQL.

La regla 7 de la lista blanca de SQL admite ``alias.nombre`` solo si ``nombre`` es una columna conocida. Esa lista
sale de ``supabase/huella_esquema.json`` (``tests/unit/test_esquema_conocido.py`` comprueba que el módulo y la huella
coinciden). Aquí se comprueba contra PostgreSQL, con ``supabase/00_instalar_todo.sql`` instalado, que:

1. las tablas y vistas de ``public`` y sus columnas son EXACTAMENTE las del módulo (si un script nuevo agrega una
   columna o tabla y no se regenera el módulo, la prueba falla y dice cuál);
2. las columnas de salida de las funciones de ``public`` (``TABLE(...)`` y parámetros ``OUT``) son las del módulo;
3. ninguna columna conocida se llama igual que una función de PostgreSQL de un argumento con efectos: ``x.nombre`` solo
   llega a una función cuando ``x`` no tiene esa columna, y así la coincidencia no abre nada. Hoy coinciden ``path`` y
   ``sha256``, ambas inmutables.

Por verificar: las funciones de las extensiones de Supabase (``extensions``...) y la versión de PostgreSQL de
producción; aquí solo se revisa la base de prueba (PostgreSQL 17.12 con ``supabase_simulado.sql``).
"""

from __future__ import annotations

from collections.abc import Mapping, Set

import asyncpg
import pytest

from control_entes.core import esquema_conocido
from control_entes.core.sql_permitido import COLUMNAS_ADICIONALES

pytestmark = pytest.mark.anyio

CONSULTA_DE_COLUMNAS = """
select c.relname::text as relacion, array_agg(a.attname::text order by a.attname) as columnas
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
 where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
 group by c.relname
 order by c.relname
"""
CONSULTA_DE_COLUMNAS_DE_FUNCIONES = """
select distinct x.nombre::text as nombre
  from pg_catalog.pg_proc p
 cross join lateral unnest(p.proargnames, p.proargmodes) as x(nombre, modo)
 where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p') and x.modo in ('t', 'o', 'b')
 order by 1
"""
CONSULTA_DE_FUNCIONES_CON_ESE_NOMBRE = """
select n.nspname::text as esquema, p.oid::regprocedure::text as firma, p.provolatile::text as volatilidad,
       p.prosecdef as security_definer
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
 where p.proname = any ($1::text[])
   and p.pronargs >= 1 and p.pronargs - p.pronargdefaults <= 1
 order by 1, 2
"""


def diferencias_de_relaciones(modulo: Mapping[str, Set[str]], vivo: Mapping[str, Set[str]]) -> dict[str, list[str]]:
    """Lo que el módulo no trae y lo que le sobra, por relación (vacío = coinciden)."""
    out: dict[str, list[str]] = {}
    for relacion in sorted(set(modulo) | set(vivo)):
        if relacion not in modulo:
            out[relacion] = ["falta en el módulo: toda la relación"]
        elif relacion not in vivo:
            out[relacion] = ["sobra en el módulo: la relación no existe en la base"]
        else:
            faltan = sorted(set(vivo[relacion]) - set(modulo[relacion]))
            sobran = sorted(set(modulo[relacion]) - set(vivo[relacion]))
            if faltan or sobran:
                out[relacion] = [f"falta {c}" for c in faltan] + [f"sobra {c}" for c in sobran]
    return out


async def _relaciones_vivas(conexion: asyncpg.Connection[asyncpg.Record]) -> dict[str, set[str]]:
    return {r["relacion"]: set(r["columnas"]) for r in await conexion.fetch(CONSULTA_DE_COLUMNAS)}


async def test_las_tablas_vistas_y_columnas_del_modulo_son_las_de_la_base_instalada(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    vivas = await _relaciones_vivas(conexion_admin)
    assert len(vivas) >= 30, "la consulta no encontró el esquema: la prueba estaría vacía"
    dif = diferencias_de_relaciones(esquema_conocido.COLUMNAS_POR_RELACION, vivas)
    assert dif == {}, (
        "core/esquema_conocido.py está desactualizado respecto del esquema instalado: regenere la huella "
        "(npm run bd:huella) y el módulo (uv run python -m control_entes.herramientas.esquema_conocido)"
    )


async def test_las_columnas_de_salida_de_las_funciones_son_las_del_modulo(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    vivas = {r["nombre"] for r in await conexion_admin.fetch(CONSULTA_DE_COLUMNAS_DE_FUNCIONES)}
    assert vivas, "la consulta no encontró funciones con TABLE(...): la prueba estaría vacía"
    assert set(esquema_conocido.COLUMNAS_DE_FUNCIONES) == vivas, (
        sorted(vivas - set(esquema_conocido.COLUMNAS_DE_FUNCIONES)),
        sorted(set(esquema_conocido.COLUMNAS_DE_FUNCIONES) - vivas),
    )


async def test_la_prueba_detecta_una_lista_desactualizada(conexion_admin: asyncpg.Connection[asyncpg.Record]) -> None:
    """Control de la propia prueba (mutación): sin una columna, con una columna de más, sin una tabla o con una tabla
    inventada, la comparación lo dice."""
    vivas = await _relaciones_vivas(conexion_admin)
    modulo = {r: set(c) for r, c in esquema_conocido.COLUMNAS_POR_RELACION.items()}
    assert diferencias_de_relaciones(modulo, vivas) == {}
    una = sorted(modulo)[0]

    sin_columna = {r: set(c) for r, c in modulo.items()}
    sin_columna[una].discard(sorted(sin_columna[una])[0])
    assert una in diferencias_de_relaciones(sin_columna, vivas)

    con_extra = {r: set(c) for r, c in modulo.items()}
    con_extra[una].add("columna_inventada")
    assert una in diferencias_de_relaciones(con_extra, vivas)

    sin_tabla = {r: set(c) for r, c in modulo.items() if r != una}
    assert una in diferencias_de_relaciones(sin_tabla, vivas)

    tabla_inventada = {**modulo, "tabla_inventada": {"x"}}
    assert "tabla_inventada" in diferencias_de_relaciones(tabla_inventada, vivas)


async def test_ninguna_columna_conocida_se_llama_como_una_funcion_con_efectos(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Toda función (de cualquier esquema) con un solo argumento obligatorio y el nombre de una columna o tabla
    conocida debe ser inmutable o estable y no ``security definer``."""
    nombres = sorted(esquema_conocido.COLUMNAS_CONOCIDAS | esquema_conocido.RELACIONES | COLUMNAS_ADICIONALES)
    filas = await conexion_admin.fetch(CONSULTA_DE_FUNCIONES_CON_ESE_NOMBRE, nombres)
    con_efectos = [
        f"{r['esquema']}.{r['firma']}" for r in filas if r["volatilidad"] not in ("i", "s") or r["security_definer"]
    ]
    assert con_efectos == []


async def test_la_comprobacion_de_coincidencias_si_ve_una_funcion_peligrosa(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Control de la propia prueba: si ``ts_stat`` (volátil) fuera una columna conocida, la consulta la señalaría."""
    filas = await conexion_admin.fetch(CONSULTA_DE_FUNCIONES_CON_ESE_NOMBRE, ["ts_stat", "lo_create", "path"])
    peligrosas = {r["firma"] for r in filas if r["volatilidad"] not in ("i", "s") or r["security_definer"]}
    assert "ts_stat(text)" in peligrosas
    assert "lo_create(oid)" in peligrosas
    assert not any(f.startswith("path(") for f in peligrosas)
