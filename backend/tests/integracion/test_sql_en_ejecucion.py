"""B-22b, ronda 2: la lista blanca de SQL también se aplica EN EJECUCIÓN (defensa en profundidad).

El candado de código (``tests/unit/test_candados_sql.py``) revisa las consultas escritas en ``src/``. Esta revisión
protege además contra el SQL que llegue por otro camino (una cadena armada, un código nuevo que el candado no vea): cada
consulta que llega a ``ConexionUsuario`` se revisa con la misma lista (``core/sql_permitido.py``) ANTES de
enviarse. Aquí se mandan, con la revisión encendida como en producción, los ataques de
``.validacion/ataques_b1*.py`` y se comprueba que ninguno llega a la base ni deja efectos.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import asyncpg
import pytest

from control_entes.core import contexto_bd
from control_entes.core.contexto_bd import SqlNoPermitido, contexto_de_usuario
from control_entes.core.sesion import Sesion
from tests.integracion.preparar_bd import BaseDePrueba, Cuenta
from tests.unit.test_candados_sql import ATAQUES_SQL, SQL_CORRECTO

pytestmark = pytest.mark.anyio


def sesion_de(cuenta: Cuenta, aal: str = "aal1") -> Sesion:
    return Sesion(
        sub=cuenta.id,
        aal=aal,  # type: ignore[arg-type]
        vence=datetime.now(UTC) + timedelta(hours=1),
        claims={"sub": cuenta.id, "aal": aal},
    )


@pytest.fixture
def revision_encendida(monkeypatch: pytest.MonkeyPatch) -> None:
    """Deja la revisión como en producción (la fixture automática de ``conftest.py`` la apagaba)."""
    monkeypatch.setattr(contexto_bd, "_REVISAR_SQL_POR_DEFECTO", True)


@pytest.mark.usefixtures("revision_encendida")
@pytest.mark.parametrize("sql", list(ATAQUES_SQL.values()), ids=list(ATAQUES_SQL))
async def test_cada_ataque_de_los_validadores_se_rechaza_antes_de_llegar_a_la_base(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, sql: str
) -> None:
    for metodo in ("execute", "fetchval"):
        with pytest.raises(SqlNoPermitido):
            async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
                await getattr(bd, metodo)(sql)


@pytest.mark.usefixtures("revision_encendida")
async def test_los_efectos_de_los_ataques_ya_no_ocurren(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Los efectos que sí se lograban con la lista negra, comprobados en la base después de intentarlos."""
    admin = base.cuentas["admin"].id
    ataques = [
        # secA lee como admin con query_to_xml (3a/C)
        (
            "select query_to_xml('select pg_catalog.set'||'_config(''request.jw'||'t.claim.sub'', ''"
            + admin
            + "'', true)', true, false, '')"
        ),
        # alter role ... set persistente (1l)
        "alter role authenticated set search_path = pg_temp, public",
        # objeto grande visible para todos los usuarios (1k)
        "select lo_from_bytea(0, 'dato de A'::bytea)::int",
        # función temporal que escribe como otro usuario (b1_5.1)
        (
            "create function pg_temp.todo() returns int language sql as 'insert into public.entes (nombre)"
            " values (''ESCRITO_COMO_ADMIN'') returning 1'"
        ),
    ]
    antes = await conexion_admin.fetchval("select count(*) from pg_largeobject_metadata")
    for sql in ataques:
        with pytest.raises(SqlNoPermitido):
            async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
                await bd.fetchval(sql)
    assert await conexion_admin.fetchval("select count(*) from pg_largeobject_metadata") == antes
    assert await conexion_admin.fetchval("select count(*) from pg_db_role_setting where setrole <> 0") == 0
    assert await conexion_admin.fetchval("select count(*) from public.entes where nombre = 'ESCRITO_COMO_ADMIN'") == 0
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:  # y la conexión sigue limpia
        assert await bd.fetchval("select public.current_rol()") == "secretario"


@pytest.mark.usefixtures("revision_encendida")
async def test_las_cadenas_de_transaccion_se_rechazan_antes_de_confirmar_nada(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    for cadena in ("commit and chain", "rollback and chain", "end and chain", "commit; begin", "commit"):
        with pytest.raises(SqlNoPermitido):
            async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"], "aal2")) as bd:
                await bd.execute("insert into public.entes (nombre) values ('CADENA_BLANCA')")
                await bd.execute(cadena)
        # Con la lista blanca ni siquiera hay «parte anterior confirmada»: el insert se deshizo con la excepción.
        assert await conexion_admin.fetchval("select count(*) from public.entes where nombre = 'CADENA_BLANCA'") == 0


@pytest.mark.usefixtures("revision_encendida")
async def test_el_sql_correcto_sigue_funcionando(pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba) -> None:
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"], "aal2")) as bd:
        assert await bd.fetchval("select public.current_rol()") == "admin"
        assert (
            await bd.fetchval("select count(*) from public.requerimientos where radicado = $1", "2026EE00000101") == 1
        )
        assert await bd.execute("update public.config set dias_rojo = dias_rojo where id = 1") == "UPDATE 1"
        filas = await bd.fetch("select s.* from public.verificar_cadena_auditoria() s")
        assert filas[0]["ok"] is True
        assert await bd.fetchval("with r as (select 1 as x) select count(*) from r;") == 1


def test_los_ejemplos_correctos_del_candado_no_se_rechazan_en_ejecucion() -> None:
    for sql in SQL_CORRECTO:
        assert contexto_bd._cebd_problemas_del_sql(sql) == (), sql


async def test_por_defecto_la_revision_en_ejecucion_esta_encendida(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.undo()  # deshace también la fixture automática: queda el valor real del código
    assert contexto_bd._REVISAR_SQL_POR_DEFECTO is True
    with pytest.raises(SqlNoPermitido):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
            await bd.execute("set role postgres")


async def test_la_opcion_explicita_puede_apagarla_solo_dentro_de_las_pruebas(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"]), revisar_sql=False) as bd:
        assert await bd.fetchval("select current_setting('request.jwt.claim.sub', true)") == base.cuentas["secA"].id
