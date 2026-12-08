"""Validación de RS-1 (8-dic-2026, validador independiente; docs/backend/VALIDACION_RS1.md).

RS-1 deja que la transacción de SOLO LECTURA se termine en segundo plano, después de responder. El implementador hizo
lo mismo con una transacción de ESCRITURA que falla: la respuesta de error salía mientras la transacción seguía abierta
(con sus candados de filas y el candado de aviso de la carga del histórico, AD-35) hasta que la tarea de segundo plano
corriera. Con el bucle de eventos ocupado, un reintento inmediato podía recibir un 409 «carga en curso» falso, y la
prueba ``test_ad35_validador_una_carga_que_falla_a_la_mitad_suelta_el_candado`` (que mira ``pg_locks`` justo después
del 422) pasaba solo porque la tarea alcanzaba a correr antes. Aquí se RETIENE la devolución en segundo plano (como si
el bucle estuviera ocupado) para que el resultado no dependa del tiempo.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

import asyncpg
import pytest

from control_entes.core import contexto_bd
from control_entes.core.contexto_bd import (
    CandadoDeAviso,
    IdentidadNoVerificada,
    contexto_de_usuario,
    leer_perfil_propio,
)
from tests.integracion.preparar_bd import BaseDePrueba
from tests.integracion.test_contexto_bd import sesion_de

pytestmark = pytest.mark.anyio

CANDADOS_DE_LA_CARGA = (
    "select count(*) from pg_catalog.pg_locks where locktype = 'advisory' and classid = 7270 and objid = 1"
)
ESTADO_DEL_PROCESO = "select state from pg_catalog.pg_stat_activity where pid = $1"


class _Fallo(Exception):
    pass


@pytest.fixture
async def retenidas(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[list[tuple[Any, Any, bool]]]:
    """Las devoluciones en segundo plano NO corren hasta el final de la prueba (bucle de eventos ocupado)."""
    lista: list[tuple[Any, Any, bool]] = []
    monkeypatch.setattr(
        contexto_bd, "_devolver_sin_esperar", lambda pool, conexion, deshacer: lista.append((pool, conexion, deshacer))
    )
    try:
        yield lista
    finally:
        while lista:
            await contexto_bd._devolver(*lista.pop(0))


async def test_una_escritura_que_falla_suelta_sus_candados_antes_de_responder(
    pool: asyncpg.Pool[asyncpg.Record],
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    retenidas: list[tuple[Any, Any, bool]],
) -> None:
    pid = None
    with pytest.raises(_Fallo):
        async with contexto_de_usuario(
            pool, sesion_de(base.cuentas["admin"]), candado=CandadoDeAviso.CARGA_HISTORICO
        ) as bd:
            pid = await bd.fetchval("select pg_backend_pid()")
            assert await conexion_admin.fetchval(CANDADOS_DE_LA_CARGA) == 1
            raise _Fallo
    # Aunque la devolución siga pendiente, la transacción fallida ya se deshizo: sin candado y sin transacción abierta.
    assert len(retenidas) == 1
    assert await conexion_admin.fetchval(CANDADOS_DE_LA_CARGA) == 0
    assert await conexion_admin.fetchval(ESTADO_DEL_PROCESO, pid) == "idle"


async def test_una_escritura_con_error_de_sql_suelta_sus_candados_antes_de_responder(
    pool: asyncpg.Pool[asyncpg.Record],
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    retenidas: list[tuple[Any, Any, bool]],
) -> None:
    pid = None
    with pytest.raises(asyncpg.DivisionByZeroError):
        async with contexto_de_usuario(
            pool, sesion_de(base.cuentas["admin"]), candado=CandadoDeAviso.CARGA_HISTORICO
        ) as bd:
            pid = await bd.fetchval("select pg_backend_pid()")
            await bd.fetchval("select 1 / $1::int", 0)
    assert len(retenidas) == 1
    assert await conexion_admin.fetchval(CANDADOS_DE_LA_CARGA) == 0
    assert await conexion_admin.fetchval(ESTADO_DEL_PROCESO, pid) == "idle"


async def test_la_lectura_sigue_terminando_en_segundo_plano(
    pool: asyncpg.Pool[asyncpg.Record],
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    retenidas: list[tuple[Any, Any, bool]],
) -> None:
    """La corrección no le quita a RS-1 su ganancia: la lectura que termina bien NO espera su ROLLBACK."""
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"]), solo_lectura=True) as bd:
        pid = await bd.fetchval("select pg_backend_pid()")
    assert retenidas == [(pool, retenidas[0][1], True)]
    assert await conexion_admin.fetchval(ESTADO_DEL_PROCESO, pid) == "idle in transaction"


async def test_el_perfil_se_niega_si_la_base_no_reconoce_al_usuario(
    pool: asyncpg.Pool[asyncpg.Record],
    base: BaseDePrueba,
    monkeypatch: pytest.MonkeyPatch,
    retenidas: list[tuple[Any, Any, bool]],
) -> None:
    """``leer_perfil_propio`` compara en Python lo que la base devolvió con el usuario pedido (como el contexto): si
    ``auth.uid()`` no fuera el ``sub`` del token, niega aunque la consulta trajera un perfil. Sin esta prueba, quitar
    esa comparación no la detectaba ninguna otra (mutación M11 de VALIDACION_RS1.md)."""
    real = contexto_bd._empezar_como_usuario

    async def con_otro_usuario(*argumentos: Any) -> Any:
        fila = await real(*argumentos)
        assert fila is not None
        return {**dict(fila), "uid": base.cuentas["secB"].id}

    monkeypatch.setattr(contexto_bd, "_empezar_como_usuario", con_otro_usuario)
    with pytest.raises(IdentidadNoVerificada):
        await leer_perfil_propio(pool, sesion_de(base.cuentas["admin"]))
    assert len(retenidas) == 1  # la conexión se devuelve igual
