"""B-22b, ronda 2 (segundo validador, 2-dic-2026): lo que sobrevive de un usuario al siguiente en la MISMA conexión,
cadenas de transacción (``commit and chain``) y verificación de identidad tras cada sentencia (solo pruebas y
desarrollo).

Cada caso reproduce un ataque de ``.validacion/ataques_b1_3.py`` y ``ataques_b1_4.py`` (PostgreSQL 17 real, datos
ficticios). Dos formas de comprobarlo:

* ``reiniciar_conexion`` (``DISCARD ALL``) sobre la MISMA conexión física: el siguiente usuario no ve nada. La misma
  prueba con el reinicio anterior de asyncpg (``get_reset_query``) FALLA para lo que no limpiaba (funciones, tipos,
  dominios,
  vistas, secuencias y tablas temporales, sentencias preparadas): así se ve que la prueba detecta el hueco.
* el pool completo: si el usuario creó objetos temporales, la conexión se descarta (``pg_my_temp_schema() <> 0``);
  si no, se reutiliza ya limpia (mismo ``pg_backend_pid``).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import asyncpg
import pytest

from control_entes.core.bd import reiniciar_conexion
from control_entes.core.config import Config
from control_entes.core.contexto_bd import (
    ConexionContaminada,
    IdentidadNoVerificada,
    TransaccionEncadenada,
    contexto_de_usuario,
)
from control_entes.core.sesion import Sesion
from control_entes.main import crear_app
from tests.integracion.preparar_bd import BaseDePrueba, Cuenta

pytestmark = pytest.mark.anyio

ESPERA_RECONEXION_S = 60.0  # RS-12: ver test_el_usuario_siguiente_no_ve_los_restos_del_anterior
TEMP_PROCS = "select count(*) from pg_catalog.pg_proc where pronamespace = pg_catalog.pg_my_temp_schema()"
TEMP_TIPOS = "select count(*) from pg_catalog.pg_type where typnamespace = pg_catalog.pg_my_temp_schema()"
TEMP_RELS = "select count(*) from pg_catalog.pg_class where relnamespace = pg_catalog.pg_my_temp_schema()"


def sesion_de(cuenta: Cuenta, aal: str = "aal1") -> Sesion:
    return Sesion(
        sub=cuenta.id,
        aal=aal,  # type: ignore[arg-type]
        vence=datetime.now(UTC) + timedelta(hours=1),
        claims={"sub": cuenta.id, "aal": aal},
    )


@dataclass(frozen=True, slots=True)
class Resto:
    """Un resto de sesión que un usuario podría dejar al siguiente."""

    nombre: str
    preparar: tuple[str, ...]  # sentencias (sin parámetros) que ejecuta el usuario A
    sondas: tuple[tuple[str, Any], ...]  # (consulta, valor esperado cuando NO queda nada)
    deja_esquema_temporal: bool  # ¿el pool debe descartar la conexión (pg_my_temp_schema() <> 0 o preparadas)?
    viejo_limpiaba: bool  # ¿lo limpiaba el reinicio anterior (RESET ALL, CLOSE ALL, UNLISTEN, candados)?


RESTOS = [
    Resto(
        "funcion_temporal",
        ("create function pg_temp.secreto() returns text language sql as $$ select 'dato de A' $$",),
        ((TEMP_PROCS, 0),),
        True,
        False,
    ),
    Resto(
        "tipo_enum_temporal",
        ("create type pg_temp.marca as enum ('dato_de_A')",),
        ((TEMP_TIPOS, 0),),
        True,
        False,
    ),
    Resto(
        "dominio_temporal",
        ("create domain pg_temp.d as text check (value <> 'dato_de_A')",),
        ((TEMP_TIPOS, 0),),
        True,
        False,
    ),
    Resto(
        "dominio_pg_temp_int4_que_le_hace_sombra_al_tipo_del_sistema",
        ("create domain pg_temp.int4 as pg_catalog.int4 check (value <> 7)",),
        (("select 7::int4", 7),),
        True,
        False,
    ),
    Resto(
        "vista_temporal",
        ("create temp view v_a as select 1 as x",),
        ((TEMP_RELS, 0),),
        True,
        False,
    ),
    Resto(
        "secuencia_temporal",
        ("create temp sequence s_a start 777",),
        ((TEMP_RELS, 0),),
        True,
        False,
    ),
    Resto(
        "tabla_temporal",
        ("create temp table t_a (x int)",),
        ((TEMP_RELS, 0),),
        True,
        False,
    ),
    Resto(
        "tabla_temporal_on_commit_drop_deja_el_esquema",
        ("create temp table t_drop (x int) on commit drop",),
        ((TEMP_RELS, 0),),  # la tabla ya no existe, pero el esquema temporal sí: lo ve la prueba de abajo
        True,
        True,
    ),
    Resto(
        "sentencia_preparada",
        ("prepare robo as select 1",),
        (("select count(*) from pg_catalog.pg_prepared_statements", 0),),
        True,
        False,
    ),
    Resto(
        "cursor_with_hold",
        ("declare c_a cursor with hold for select 1",),
        (("select count(*) from pg_catalog.pg_cursors where name <> ''", 0),),
        False,
        True,
    ),
    Resto(
        "listen",
        ("listen canal_a",),
        (("select count(*) from pg_catalog.pg_listening_channels()", 0),),
        False,
        True,
    ),
    Resto(
        "candado_de_aviso_de_sesion",
        ("select pg_advisory_lock(4242)",),
        (
            (
                "select count(*) from pg_catalog.pg_locks"
                " where locktype = 'advisory' and pid = pg_catalog.pg_backend_pid()",
                0,
            ),
        ),
        False,
        True,
    ),
    Resto(
        "variables_de_sesion_search_path_y_propias",
        ("set search_path = pg_temp, public", "set mi.dato = 'dato_de_A'"),
        (
            ("select current_setting('search_path') like '%pg_temp%'", False),
            ("select coalesce(current_setting('mi.dato', true), '')", ""),
        ),
        False,
        True,
    ),
]
IDS = [r.nombre for r in RESTOS]


async def _conexion_de_la_aplicacion(base: BaseDePrueba) -> asyncpg.Connection[asyncpg.Record]:
    """Una conexión como ``ce_app`` con la misma configuración del pool (sin caché de sentencias)."""
    return await asyncpg.connect(base.url_app, statement_cache_size=0)


async def _preparar(con: Any, resto: Resto) -> None:
    for sentencia in resto.preparar:
        if sentencia.startswith("declare"):
            await con.execute(f"begin; {sentencia}; commit")  # un cursor WITH HOLD vive hasta el fin de la sesión
        else:
            await con.execute(sentencia)


# ---------------------------------------------------------------------------------------------------------------------
# A. Misma conexión física, sin pasar por el descarte: DISCARD ALL limpia; el reinicio anterior no lo hacía
# ---------------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("resto", RESTOS, ids=IDS)
async def test_discard_all_deja_la_misma_conexion_sin_restos_del_usuario_anterior(
    base: BaseDePrueba, resto: Resto
) -> None:
    con = await _conexion_de_la_aplicacion(base)
    try:
        await _preparar(con, resto)
        pid = await con.fetchval("select pg_backend_pid()")
        await reiniciar_conexion(con)
        assert await con.fetchval("select pg_backend_pid()") == pid  # la MISMA conexión física
        for consulta, esperado in resto.sondas:
            assert await con.fetchval(consulta) == esperado, consulta
    finally:
        await con.close()


@pytest.mark.parametrize("resto", RESTOS, ids=IDS)
async def test_el_reinicio_anterior_de_asyncpg_no_limpiaba_los_objetos_temporales(
    base: BaseDePrueba, resto: Resto
) -> None:
    """Prueba de la prueba: con el reinicio de antes (``get_reset_query``) los restos SÍ quedaban a la vista."""
    con = await _conexion_de_la_aplicacion(base)
    try:
        await _preparar(con, resto)
        await con.execute(con.get_reset_query())
        resultados = []
        for consulta, esperado in resto.sondas:
            try:
                resultados.append(await con.fetchval(consulta) == esperado)
            except asyncpg.PostgresError:  # p. ej. el dominio pg_temp.int4 rechaza el 7: el ataque sigue funcionando
                resultados.append(False)
        assert all(resultados) == resto.viejo_limpiaba, (resto.nombre, resultados)
    finally:
        await con.close()


# ---------------------------------------------------------------------------------------------------------------------
# A. Con el pool completo: el usuario siguiente no ve nada, y los objetos temporales descartan la conexión
# ---------------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("resto", RESTOS, ids=IDS)
async def test_el_usuario_siguiente_no_ve_los_restos_del_anterior(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, resto: Resto
) -> None:
    async with pool.acquire() as con:
        antes = await con.fetchval("select pg_backend_pid()")
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
        for sentencia in resto.preparar:
            if sentencia.startswith("select"):
                await bd.fetchval(sentencia)
            else:
                await bd.execute(sentencia)
    # RS-12 (revisión senior del 8-dic-2026): cuando la conexión de A se descarta, el pool de UNA conexión tiene que
    # abrir otra, y asyncpg cuenta ese tiempo dentro de la espera de ``acquire`` (asyncpg 0.32.0 ``pool.py``
    # ``Pool._acquire`` → ``PoolConnectionHolder.acquire`` → ``connect``). En un equipo cargado (batería de 50 min)
    # abrir una conexión de PostgreSQL en Windows pasó de los 5 s de ``ESPERA_POR_CONEXION_S`` y dio ``BdNoDisponible``.
    # Lo que esta prueba comprueba es que B no ve los restos de A, no el tiempo de reconexión: B espera hasta 60 s.
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["secB"]), espera_s=ESPERA_RECONEXION_S) as bd:
        pid = await bd.fetchval("select pg_backend_pid()")
        for consulta, esperado in resto.sondas:
            assert await bd.fetchval(consulta) == esperado, consulta
    if resto.deja_esquema_temporal:
        assert pid != antes  # la conexión del usuario A se descartó
    else:
        assert pid == antes  # se reutilizó la misma conexión física, ya limpia por DISCARD ALL


async def test_un_objeto_temporal_que_el_descarte_de_tablas_no_ve_igual_descarta_la_conexion(
    pool: asyncpg.Pool[asyncpg.Record],
) -> None:
    """Una función temporal no es una tabla: la comprobación anterior no la veía. Tras ``DISCARD ALL`` ya no hay
    función, pero sí el esquema temporal: el pool lo detecta y descarta la conexión (``pg_my_temp_schema() <> 0``)."""
    con = await pool.acquire()
    await con.execute("create function pg_temp.f() returns int language sql as 'select 1'")
    with pytest.raises(ConexionContaminada, match="esquema temporal"):
        await pool.release(con)


async def test_el_esquema_temporal_sobrevive_a_discard_all_y_el_pool_lo_comprueba(
    pool: asyncpg.Pool[asyncpg.Record],
) -> None:
    """Tabla ``ON COMMIT DROP``: se borra sola y ``DISCARD ALL`` no deja nada que ver, pero ``pg_temp_N`` queda."""
    con = await pool.acquire()
    async with con.transaction():
        await con.execute("create temp table t_drop (x int) on commit drop")
    await reiniciar_conexion(con)
    assert await con.fetchval(TEMP_RELS) == 0
    assert await con.fetchval("select pg_catalog.pg_my_temp_schema()::int") != 0  # el esquema sigue ahí
    with pytest.raises(ConexionContaminada, match="esquema temporal"):
        await pool.release(con)


async def test_una_conexion_que_nunca_uso_objetos_temporales_se_reutiliza(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    async with pool.acquire() as con:
        antes = await con.fetchval("select pg_backend_pid()")
    for _ in range(3):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
            assert await bd.fetchval("select pg_catalog.pg_my_temp_schema()::int") == 0
    async with pool.acquire() as con:
        assert await con.fetchval("select pg_backend_pid()") == antes  # sin descartes: no hay costo en el caso normal


# ---------------------------------------------------------------------------------------------------------------------
# C. commit and chain (y formas equivalentes): se detecta; con la identidad restablecida también
# ---------------------------------------------------------------------------------------------------------------------
CADENAS = ["commit and chain", "rollback and chain", "end and chain", "commit; begin"]


@pytest.mark.parametrize("cadena", CADENAS)
async def test_una_cadena_de_transaccion_se_detecta_y_no_se_confirma_nada_mas(
    pool: asyncpg.Pool[asyncpg.Record],
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    cadena: str,
) -> None:
    nombre = f"CADENA_{cadena.replace(' ', '_').replace(';', '')}"
    with pytest.raises(TransaccionEncadenada):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"], "aal2")) as bd:
            await bd.execute("insert into public.entes (nombre) values ($1)", nombre)
            await bd.execute(cadena)
    # Límite documentado: la parte anterior a la cadena SÍ pudo quedar confirmada (commit and chain / end and chain /
    # commit; begin) o deshecha (rollback and chain). Lo que se evita es lo que vendría después, y se avisa.
    filas = await conexion_admin.fetchval("select count(*) from public.entes where nombre = $1", nombre)
    assert filas == (0 if cadena == "rollback and chain" else 1)
    await conexion_admin.execute("delete from public.entes where nombre = $1", nombre)


@pytest.mark.parametrize("cadena", CADENAS)
async def test_una_cadena_con_la_identidad_restablecida_tambien_se_detecta(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, cadena: str
) -> None:
    """El caso que ni el rol ni ``auth.uid()`` delatan: tras la cadena el código vuelve a fijar rol y usuario. Solo el
    marcador de la transacción (``transaction_timestamp()``) cambia."""
    admin = base.cuentas["admin"].id
    with pytest.raises(TransaccionEncadenada):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"], "aal2")) as bd:
            await bd.execute(cadena)
            await bd.execute("set local role authenticated")
            await bd.fetchval("select set_config('request.jwt.claim.sub', $1, true)", admin)
            await bd.fetchval(
                "select set_config('request.jwt.claims', $1, true)", '{"sub":"' + admin + '","aal":"aal2"}'
            )
            assert await bd.fetchval("select auth.uid()::text") == admin  # la identidad ya está restablecida


async def test_con_la_verificacion_por_sentencia_la_cadena_se_detiene_en_esa_misma_sentencia(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    despues: list[str] = []
    with pytest.raises(TransaccionEncadenada):
        async with contexto_de_usuario(
            pool, sesion_de(base.cuentas["admin"], "aal2"), verificar_cada_sentencia=True
        ) as bd:
            await bd.execute("commit and chain")
            despues.append("se ejecutó algo después de la cadena")
            await bd.execute("insert into public.entes (nombre) values ('CADENA_DESPUES')")
    assert despues == []
    assert await conexion_admin.fetchval("select count(*) from public.entes where nombre = 'CADENA_DESPUES'") == 0


async def test_una_transaccion_normal_no_da_falsas_alarmas_con_el_marcador(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    for verificar in (False, True):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"]), verificar_cada_sentencia=verificar) as bd:
            for _ in range(5):
                assert await bd.fetchval("select public.current_rol()") == "secretario"
            assert await bd.execute("savepoint s") == "SAVEPOINT"  # un savepoint no cambia la transacción
            assert await bd.execute("release savepoint s") == "RELEASE"


# ---------------------------------------------------------------------------------------------------------------------
# E. Verificación de identidad tras cada sentencia (solo pruebas y desarrollo)
# ---------------------------------------------------------------------------------------------------------------------
async def test_sin_la_opcion_el_cambio_de_rol_solo_se_ve_al_final(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    ejecutadas: list[str] = []
    with pytest.raises(IdentidadNoVerificada):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"], "aal2")) as bd:
            await bd.execute("reset role")
            ejecutadas.append("después del cambio de rol")
    assert ejecutadas == ["después del cambio de rol"]


@pytest.mark.parametrize(
    ("sentencia", "parametros"),
    [
        ("reset role", ()),
        ("select set_config('request.jwt.claim.sub', $1, true)", ("00000000-0000-4000-8000-0000000000a1",)),
        ("select set_config('pm.interno', '1', true)", ()),
        ("select set_config('req.interno', '1', true)", ()),  # script 39 (H10)
    ],
    ids=["reset_role", "cambio_de_usuario", "marca_interna", "marca_interna_requerimientos"],
)
async def test_con_la_opcion_el_cambio_de_identidad_se_detiene_en_esa_misma_sentencia(
    pool: asyncpg.Pool[asyncpg.Record],
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    sentencia: str,
    parametros: tuple[str, ...],
) -> None:
    antes = await conexion_admin.fetchval("select dias_rojo from public.config where id = 1")
    ejecutadas: list[str] = []
    cuenta = base.cuentas["secA"] if parametros else base.cuentas["admin"]
    with pytest.raises(IdentidadNoVerificada):
        async with contexto_de_usuario(pool, sesion_de(cuenta, "aal2"), verificar_cada_sentencia=True) as bd:
            await bd.execute(sentencia, *parametros)
            ejecutadas.append("lo que venía después")
            await bd.execute("update public.config set dias_rojo = $1 where id = 1", antes + 5)
    assert ejecutadas == []  # la verificación por sentencia cortó ahí mismo
    assert await conexion_admin.fetchval("select dias_rojo from public.config where id = 1") == antes


async def test_con_la_opcion_una_sesion_normal_funciona_igual(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    original = await conexion_admin.fetchval("select dias_rojo from public.config where id = 1")
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"], "aal2"), verificar_cada_sentencia=True) as bd:
        assert await bd.execute("update public.config set dias_rojo = $1 where id = 1", original + 1) == "UPDATE 1"
        assert await bd.fetchval("select auth.uid()::text") == base.cuentas["admin"].id
    assert await conexion_admin.fetchval("select dias_rojo from public.config where id = 1") == original + 1
    await conexion_admin.execute("update public.config set dias_rojo = $1 where id = 1", original)


# ---------------------------------------------------------------------------------------------------------------------
# E conectada (ronda 3): la variable de entorno llega a contexto_de_usuario SIN pasar la opción en la llamada
# ---------------------------------------------------------------------------------------------------------------------
async def test_con_la_variable_encendida_el_cambio_de_identidad_se_detiene_sin_pasar_la_opcion(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    config = Config(
        entorno="prueba", origenes_permitidos=("https://app.ejemplo.test",), bd_verificar_identidad_por_sentencia=True
    )
    crear_app(config)  # lo que hace el arranque real con CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA=1
    antes = await conexion_admin.fetchval("select dias_rojo from public.config where id = 1")
    ejecutadas: list[str] = []
    with pytest.raises(IdentidadNoVerificada):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"], "aal2")) as bd:  # sin la opción
            await bd.execute("reset role")
            ejecutadas.append("lo que venía después")
            await bd.execute("update public.config set dias_rojo = $1 where id = 1", antes + 5)
    assert ejecutadas == []  # se cortó en la misma sentencia
    assert await conexion_admin.fetchval("select dias_rojo from public.config where id = 1") == antes


async def test_con_la_variable_apagada_el_cambio_de_identidad_solo_se_ve_al_final(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    crear_app(Config(entorno="prueba", origenes_permitidos=("https://app.ejemplo.test",)))
    ejecutadas: list[str] = []
    with pytest.raises(IdentidadNoVerificada):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"], "aal2")) as bd:
            await bd.execute("reset role")
            ejecutadas.append("después del cambio de rol")
    assert ejecutadas == ["después del cambio de rol"]


async def test_la_opcion_explicita_en_la_llamada_manda_sobre_la_variable(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    crear_app(
        Config(
            entorno="prueba",
            origenes_permitidos=("https://app.ejemplo.test",),
            bd_verificar_identidad_por_sentencia=True,
        )
    )
    ejecutadas: list[str] = []
    with pytest.raises(IdentidadNoVerificada):
        async with contexto_de_usuario(
            pool, sesion_de(base.cuentas["admin"], "aal2"), verificar_cada_sentencia=False
        ) as bd:
            await bd.execute("reset role")
            ejecutadas.append("después del cambio de rol")
    assert ejecutadas == ["después del cambio de rol"]
