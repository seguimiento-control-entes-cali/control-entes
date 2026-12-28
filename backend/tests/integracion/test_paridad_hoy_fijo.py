"""H-1 de docs/backend/VALIDACION_PR_266.md §8: la comparación B-51 no depende de la hora en que corre.

El trabajo «paridad» falló el 28-dic-2026 a las 05:00:00 UTC (medianoche de Colombia) con una sola diferencia, en
``historico.radicados · al terminar · admin``: ``hoy`` = 2026-12-28 en el camino directo y 2026-12-27 en el backend, y
los ``ret`` (días hábiles de retraso) de los abiertos con un día de diferencia (artefacto paridad-b51 de la ejecución
52227713340, intento 1). Cada camino pide ``public.hoy_colombia()`` a SU base gemela en su propio instante.

Arreglo: ``tests/paridad/bases.py`` (``fijar_hoy``) deja ``hoy_colombia()`` del molde en una fecha constante antes de
los datos, y las dos gemelas la heredan. Estas pruebas fallan sin él (sin ``fijar_hoy``, o si no fija nada).
"""

from __future__ import annotations

import inspect
import re
import secrets
from pathlib import Path

import asyncpg
import pytest

from control_entes.modules.historico.dominio.dias_habiles import habiles_entre
from tests.integracion.preparar_bd import url_para
from tests.paridad.bases import VAR_HOY, fijar_hoy, hoy_pedido, llenar

pytestmark = pytest.mark.anyio

SCRIPT_22 = Path(__file__).resolve().parents[3] / "supabase" / "22_fecha_colombia.sql"
FECHA_FIJA = "2001-02-03"  # nunca es «hoy»: si la función siguiera leyendo now(), daría otra fecha


def _funciones_del_22() -> str:
    """Las dos funciones TAL CUAL del 22 (22_fecha_colombia.sql:59-62), para no copiarlas a mano."""
    texto = SCRIPT_22.read_text(encoding="utf-8")
    encontradas = re.findall(r"create or replace function public\.(?:fecha|hoy)_colombia\(.*?\$\$;", texto, re.S)
    assert len(encontradas) == 2, "22_fecha_colombia.sql cambió: revise fecha_colombia y hoy_colombia"
    return "\n".join(encontradas)


def test_un_dia_de_diferencia_en_hoy_cambia_los_ret_como_en_el_fallo() -> None:
    """La causa, reproducida sin reloj: con «hoy» del lunes 28 y del domingo 27, el mismo abierto da ret 43 y 42."""
    fmax = "2026-10-23"
    assert habiles_entre(fmax, "2026-12-28") == habiles_entre(fmax, "2026-12-27") + 1


def test_el_molde_fija_hoy_justo_despues_del_instalador() -> None:
    """``llenar`` necesita el Storage real (Docker, solo en Actions): se comprueba el orden en su código. Antes de los
    datos ficticios, para que la semilla y los valores por defecto usen también la fecha de la corrida."""
    codigo = inspect.getsource(llenar)
    instalador = codigo.index("INSTALADOR.read_text")
    fijar = codigo.index("g.hoy = await fijar_hoy(con, hoy_pedido())")
    assert instalador < fijar < codigo.index("VOLUMEN_SQL.read_text") < codigo.index("SEMILLA_SQL.read_text")
    assert codigo.index("SEMILLA_SQL.read_text") < codigo.index("template")  # las dos copias, después


def test_la_fecha_pedida_se_valida() -> None:
    assert hoy_pedido({}) is None
    assert hoy_pedido({VAR_HOY: " 2026-12-27 "}) == "2026-12-27"
    for malo in (
        "2026-12-32",
        "27/12/2026",
        "2026-12-27'; select 1 --",
        "2026-1-7",
        "20261227",
        "2026-W52-1",
        "2026-12-27T00",
    ):
        with pytest.raises(RuntimeError, match=VAR_HOY):
            hoy_pedido({VAR_HOY: malo})


async def test_las_dos_gemelas_tienen_el_mismo_hoy_fijo_sin_importar_el_instante(url_servidor: str) -> None:
    sello = secrets.token_hex(4)
    molde, a, b = f"ce_hoy_molde_{sello}", f"ce_hoy_a_{sello}", f"ce_hoy_b_{sello}"
    rol = f"ce_hoy_rol_{sello}"
    servidor = await asyncpg.connect(url_servidor)
    try:
        await servidor.execute(f'create database "{molde}"')  # nombres generados aquí, sin entrada externa
        await servidor.execute(f'create role "{rol}" nologin')
        con = await asyncpg.connect(url_para(url_servidor, molde))
        try:
            await con.execute(_funciones_del_22())
            await con.execute("revoke all on function public.hoy_colombia() from public")
            await con.execute(f'grant execute on function public.hoy_colombia() to "{rol}"')
            real = await con.fetchval("select public.hoy_colombia()::text")
            assert real != FECHA_FIJA  # antes de fijarla, la del 22 lee el reloj
            assert await fijar_hoy(con, FECHA_FIJA) == FECHA_FIJA
            # Misma firma y volatilidad que la del 22; los permisos no cambian
            fila = await con.fetchrow(
                "select provolatile::text as volatilidad, proconfig, pg_get_functiondef(oid) as definicion from pg_proc"
                " where oid = 'public.hoy_colombia()'::regprocedure"
            )
            assert fila is not None
            assert fila["volatilidad"] == "s"
            assert fila["proconfig"] == ['search_path=""']
            assert "now()" not in fila["definicion"]
            assert await con.fetchval(f"select has_function_privilege('{rol}', 'public.hoy_colombia()', 'execute')")
            assert not await con.fetchval("select has_function_privilege('public', 'public.hoy_colombia()', 'execute')")
            # fecha_colombia sigue igual: la cuenta de la medianoche (22:244-246) no cambia
            assert await con.fetchval("select public.fecha_colombia('2026-12-28 04:59:59+00')::text") == "2026-12-27"
            assert await con.fetchval("select public.fecha_colombia('2026-12-28 05:00:00+00')::text") == "2026-12-28"
        finally:
            await con.close()
        for copia in (a, b):
            await servidor.execute(f'create database "{copia}" template "{molde}"')
        # Cada camino pregunta a su base, en su conexión y en su transacción (otro now()): la respuesta es la misma
        vistas = []
        for copia in (a, b, a):
            c = await asyncpg.connect(url_para(url_servidor, copia))
            try:
                vistas.append(await c.fetchval("select public.hoy_colombia()::text"))
            finally:
                await c.close()
        assert vistas == [FECHA_FIJA] * 3
    finally:
        for nombre in (a, b, molde):
            await servidor.execute(f'drop database if exists "{nombre}"')
        await servidor.execute(f'drop role if exists "{rol}"')
        await servidor.close()


async def test_sin_fecha_pedida_fija_la_de_colombia_al_armar_el_molde(url_servidor: str) -> None:
    sello = secrets.token_hex(4)
    molde = f"ce_hoy_molde_{sello}"
    servidor = await asyncpg.connect(url_servidor)
    try:
        await servidor.execute(f'create database "{molde}"')
        con = await asyncpg.connect(url_para(url_servidor, molde))
        try:
            await con.execute(_funciones_del_22())
            antes = await con.fetchval("select public.fecha_colombia(now())::text")
            fijada = await fijar_hoy(con)
            despues = await con.fetchval("select public.fecha_colombia(now())::text")
            assert fijada in (antes, despues)  # si justo cruzó la medianoche, cualquiera de las dos
            definicion = await con.fetchval("select pg_get_functiondef('public.hoy_colombia()'::regprocedure)")
            assert f"date '{fijada}'" in definicion
            assert "now()" not in definicion
        finally:
            await con.close()
    finally:
        await servidor.execute(f'drop database if exists "{molde}"')
        await servidor.close()
