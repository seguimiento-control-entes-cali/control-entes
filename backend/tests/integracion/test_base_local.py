"""B-21: la base local queda instalada como produce el 00_instalar_todo.sql, con datos ficticios y auditoría íntegra."""

from __future__ import annotations

import asyncpg
import pytest

from tests.integracion.preparar_bd import BaseDePrueba, verificar_cadena_como_admin

pytestmark = pytest.mark.anyio


async def test_la_instalacion_termino_sin_tablas_faltantes(conexion_admin: asyncpg.Connection[asyncpg.Record]) -> None:
    tablas = await conexion_admin.fetchval(
        "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'"
    )
    # 27 de los scripts 01 a 51, descargas del 53, pm_motivos del 60, req_avisos del 66 y orfeo_solicitudes del 71
    assert tablas == 31
    sin_rls = await conexion_admin.fetchval(
        "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'"
        " and not relrowsecurity"
    )
    assert sin_rls == 0


async def test_version_de_postgresql_registrada(conexion_admin: asyncpg.Connection[asyncpg.Record]) -> None:
    version = int(await conexion_admin.fetchval("show server_version_num"))
    assert version >= 150000  # el diseño pide PostgreSQL 15 o más nuevo (producción: por verificar)


async def test_hay_una_cuenta_por_rol_y_datos_ficticios(
    conexion_admin: asyncpg.Connection[asyncpg.Record], base: BaseDePrueba
) -> None:
    roles = {r["rol"] for r in await conexion_admin.fetch("select rol from public.profiles where activo")}
    assert roles == {"admin", "alcalde", "control_interno", "secretario", "enlace"}
    assert await conexion_admin.fetchval("select count(*) from public.requerimientos") == 2
    assert len(base.cuentas) == 7


async def test_la_cadena_de_auditoria_es_integra(
    conexion_admin: asyncpg.Connection[asyncpg.Record], base: BaseDePrueba
) -> None:
    resultado = await verificar_cadena_como_admin(conexion_admin, base.cuentas["admin"].id)
    assert resultado["ok"] is True
    assert resultado["primer_id_roto"] is None
    assert resultado["total"] > 0
