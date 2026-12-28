"""B-22: usuario por transacción (``core/contexto_bd.py`` y ``core/bd.py``) contra PostgreSQL real.

Cubre V-01 (sub inválido), V-02 (la conexión vuelve limpia al pool, comprobado con la MISMA conexión física),
V-05 (``statement_timeout`` local) y V-09 (las funciones del script 36 rechazan sin usuario).
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import UTC, datetime, timedelta
from typing import Any

import asyncpg
import pytest

from control_entes.core.bd import ConexionNoPermitida, crear_pool
from control_entes.core.contexto_bd import (
    BdNoDisponible,
    ConexionContaminada,
    ErrorContextoBd,
    IdentidadNoVerificada,
    TransaccionAbortada,
    TransaccionTerminada,
    UsuarioInvalido,
    contexto_de_usuario,
    esperar_devoluciones,
    validar_sub,
)
from control_entes.core.sesion import Sesion
from tests.integracion.preparar_bd import BaseDePrueba, Cuenta

pytestmark = pytest.mark.anyio

ROL_DE_CADA_CUENTA = {
    "admin": "admin",
    "alcalde": "alcalde",
    "ci": "control_interno",
    "secA": "secretario",
    "enlA": "enlace",
    "secB": "secretario",
}


def sesion_de(cuenta: Cuenta, aal: str = "aal2", **claims: Any) -> Sesion:
    return Sesion(
        sub=cuenta.id,
        aal=aal,  # type: ignore[arg-type]
        vence=datetime.now(UTC) + timedelta(hours=1),
        claims={"sub": cuenta.id, "aal": aal, **claims},
    )


def sesion_cruda(sub: Any, aal: Any = "aal2") -> Sesion:
    """Sesión que se salta la validación de ``sesion_desde_claims``: para probar que el contexto se defiende solo."""
    return Sesion(sub=sub, aal=aal, vence=datetime.now(UTC) + timedelta(hours=1))


ESTADO = (
    "select pg_backend_pid() as pid, current_user::text as usuario, session_user::text as sesion,"
    " coalesce(current_setting('request.jwt.claims', true), '') as claims,"
    " coalesce(current_setting('request.jwt.claim.sub', true), '') as sub,"
    " coalesce(current_setting('pm.interno', true), '') as pm_interno,"
    " current_setting('statement_timeout') as tiempo"
)


async def estado_crudo(pool: asyncpg.Pool[asyncpg.Record]) -> asyncpg.Record:
    """Estado de la conexión tal como la entrega el pool (sin pasar por el contexto)."""
    async with pool.acquire() as con:
        fila = await con.fetchrow(ESTADO)
    assert fila is not None
    return fila


def assert_limpia(fila: asyncpg.Record) -> None:
    assert fila["usuario"] == "ce_app"
    assert fila["sesion"] == "ce_app"
    assert fila["claims"] == ""
    assert fila["sub"] == ""
    assert fila["pm_interno"] == ""
    assert fila["tiempo"] == "0"


class PoolQueNoDebeUsarse:
    """Demuestra que una petición inválida se rechaza ANTES de pedir una conexión a la base."""

    async def acquire(self, **_: object) -> None:
        raise AssertionError("se pidió una conexión a la base con datos inválidos")


POOL_FALSO: Any = PoolQueNoDebeUsarse()
# Desde el script 62 el Super administrador cambia el asunto solo con «Corregir» (con motivo); un update
# directo se rechaza (supabase/62_corregir_requerimiento.sql:110-116). Sin usuario (RESTAURAR_ASUNTO, como
# postgres) la guarda no actúa (:100).
ACTUALIZAR_ASUNTO = (
    "select public.corregir_requerimiento(id, radicado, ente_id, dependencia_id, asunto || ' (editado)',"
    " fecha_radicacion, fecha_limite, 'Prueba de la cadena de auditoría')"
    " from public.requerimientos where radicado = '2026EE00000101'"
)
RESTAURAR_ASUNTO = (
    "update public.requerimientos set asunto = replace(asunto, ' (editado)', '') where radicado = '2026EE00000101'"
)


# ---------------------------------------------------------------------------------------------------------------------
# Sin usuario → permiso denegado
# ---------------------------------------------------------------------------------------------------------------------
async def test_sin_usuario_la_base_niega_el_permiso(pool: asyncpg.Pool[asyncpg.Record]) -> None:
    async with pool.acquire() as con:
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await con.fetchval("select count(*) from public.requerimientos")
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await con.fetchval("select count(*) from public.profiles")


# ---------------------------------------------------------------------------------------------------------------------
# Con usuario → current_rol() correcto
# ---------------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("clave", list(ROL_DE_CADA_CUENTA))
async def test_con_usuario_current_rol_es_el_de_la_cuenta(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, clave: str
) -> None:
    cuenta = base.cuentas[clave]
    async with contexto_de_usuario(pool, sesion_de(cuenta)) as bd:
        assert await bd.fetchval("select public.current_rol()") == ROL_DE_CADA_CUENTA[clave]
        assert await bd.fetchval("select auth.uid()::text") == cuenta.id
        assert await bd.fetchval("select current_user") == "authenticated"


async def test_los_cinco_roles_aparecen(base: BaseDePrueba) -> None:
    assert set(ROL_DE_CADA_CUENTA.values()) == {"admin", "alcalde", "secretario", "enlace", "control_interno"}
    assert {c.rol for c in base.cuentas.values() if c.activo} == set(ROL_DE_CADA_CUENTA.values())


@pytest.mark.parametrize(
    ("clave", "aal", "esperado"),
    [
        ("admin", "aal1", None),  # admin sin aal2 → sin rol (script 27)
        ("admin", "aal2", "admin"),
        ("alcalde", "aal1", None),  # con factor verificado y sin aal2 → sin rol
        ("alcalde", "aal2", "alcalde"),
        ("ci", "aal1", None),
        ("ci", "aal2", "control_interno"),
        ("secA", "aal1", "secretario"),  # secretarios y enlaces no exigen aal2
        ("enlA", "aal1", "enlace"),
        ("inactivo", "aal2", None),  # cuenta desactivada
    ],
)
async def test_el_nivel_de_verificacion_cambia_el_rol_efectivo(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, clave: str, aal: str, esperado: str | None
) -> None:
    async with contexto_de_usuario(pool, sesion_de(base.cuentas[clave], aal)) as bd:
        assert await bd.fetchval("select public.current_rol()") == esperado


async def test_el_payload_completo_llega_y_el_token_no_decide_su_propio_rol(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    sesion = sesion_de(
        base.cuentas["secA"], "aal1", role="service_role", email="x@ejemplo.test", amr=[{"method": "otp"}]
    )
    async with contexto_de_usuario(pool, sesion) as bd:
        claims = json.loads(await bd.fetchval("select current_setting('request.jwt.claims')"))
        assert await bd.fetchval("select current_setting('request.jwt.claim.sub')") == base.cuentas["secA"].id
        assert await bd.fetchval("select auth.jwt() ->> 'aal'") == "aal1"
    assert claims["role"] == "authenticated"  # el «service_role» del token se ignora
    assert claims["sub"] == base.cuentas["secA"].id
    assert claims["aal"] == "aal1"
    assert claims["email"] == "x@ejemplo.test"  # el resto del payload sí pasa (V-05)
    assert claims["amr"] == [{"method": "otp"}]


async def test_el_sub_en_mayusculas_se_normaliza(pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba) -> None:
    sesion = sesion_cruda(base.cuentas["admin"].id.upper())
    async with contexto_de_usuario(pool, sesion) as bd:
        assert await bd.fetchval("select auth.uid()::text") == base.cuentas["admin"].id


async def test_un_usuario_valido_pero_sin_perfil_no_tiene_rol(pool: asyncpg.Pool[asyncpg.Record]) -> None:
    desconocido = "11111111-1111-4111-8111-111111111111"
    async with contexto_de_usuario(pool, sesion_cruda(desconocido)) as bd:
        assert await bd.fetchval("select auth.uid()::text") == desconocido
        assert await bd.fetchval("select public.current_rol()") is None
        assert await bd.fetchval("select count(*) from public.requerimientos") == 0


# ---------------------------------------------------------------------------------------------------------------------
# V-01: sub vacío / nulo / no UUID → el contexto se niega SIN tocar la base
# ---------------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "sub",
    [
        "",
        " ",
        None,
        123,
        b"00000000-0000-4000-8000-0000000000a1",
        "no-es-un-uuid",
        "00000000-0000-0000-0000-000000000000",  # UUID nulo
        "00000000000040008000000000000a1",  # corto
        "0000000000004000800000000000a1a1",  # 32 hex sin guiones
        "{00000000-0000-4000-8000-0000000000a1}",
        "urn:uuid:00000000-0000-4000-8000-0000000000a1",
        " 00000000-0000-4000-8000-0000000000a1",
        "00000000-0000-4000-8000-0000000000a1\n",
        "00000000-0000-4000-8000-0000000000a1'; select 1; --",
        "٠٠٠٠٠٠٠٠-٠٠٠٠-٤٠٠٠-٨٠٠٠-٠٠٠٠٠٠٠٠٠٠a١",  # dígitos no ASCII
    ],
)
async def test_un_sub_invalido_se_rechaza_antes_de_pedir_conexion(sub: Any) -> None:
    with pytest.raises(UsuarioInvalido):
        async with contexto_de_usuario(POOL_FALSO, sesion_cruda(sub)):
            pytest.fail("no debió entrar al contexto")


@pytest.mark.parametrize("aal", ["", None, "aal3", "AAL2", "aal2 ", 2])
async def test_un_aal_invalido_se_rechaza(aal: Any) -> None:
    with pytest.raises(UsuarioInvalido):
        async with contexto_de_usuario(POOL_FALSO, sesion_cruda("00000000-0000-4000-8000-0000000000a1", aal)):
            pytest.fail("no debió entrar al contexto")


@pytest.mark.parametrize("tiempo", [0, -1, True, 600_001, 10**9, "8000", 1.5, None])
async def test_un_tiempo_maximo_invalido_se_rechaza(tiempo: Any) -> None:
    sesion = sesion_cruda("00000000-0000-4000-8000-0000000000a1")
    with pytest.raises(UsuarioInvalido):
        async with contexto_de_usuario(POOL_FALSO, sesion, timeout_sentencia_ms=tiempo):
            pytest.fail("no debió entrar al contexto")


async def test_claims_que_no_son_json_o_demasiado_grandes_se_rechazan() -> None:
    base_sesion = sesion_cruda("00000000-0000-4000-8000-0000000000a1")
    malos = [
        Sesion(base_sesion.sub, "aal2", base_sesion.vence, {"x": object()}),
        Sesion(base_sesion.sub, "aal2", base_sesion.vence, {"x": float("nan")}),
        Sesion(base_sesion.sub, "aal2", base_sesion.vence, {"x": "a" * 20_000}),
    ]
    for sesion in malos:
        with pytest.raises(UsuarioInvalido):
            async with contexto_de_usuario(POOL_FALSO, sesion):
                pytest.fail("no debió entrar al contexto")


def test_validar_sub_devuelve_el_uuid_canonico() -> None:
    assert validar_sub("00000000-0000-4000-8000-0000000000A1") == "00000000-0000-4000-8000-0000000000a1"


async def test_el_riesgo_que_evita_el_contexto_sin_sub_authenticated_se_salta_pm_eliminar_plan(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    """Demostración de V-01 (se deshace): ``authenticated`` SIN sub pasa el control de ``pm_eliminar_plan``.

    Esto es lo que el contexto impide al negarse a cambiar de rol sin un ``sub`` válido. Con un ``sub`` válido pero sin
    perfil, la función sí rechaza.
    """
    plan = "00000000-0000-4000-8000-0000000000b1"
    async with pool.acquire() as con:
        with pytest.raises(RuntimeError, match="deshacer"):
            async with con.transaction():
                await con.execute("set local role authenticated")  # SIN fijar ningún usuario
                await con.execute("select public.pm_eliminar_plan($1::uuid)", plan)  # no niega: borró el plan
                assert await con.fetchval("select count(*) from public.pm_planes where id = $1::uuid", plan) == 0
                raise RuntimeError("deshacer")
    with pytest.raises(asyncpg.RaiseError, match="Solo el Super administrador o Control Interno"):
        async with contexto_de_usuario(pool, sesion_cruda("11111111-1111-4111-8111-111111111111")) as bd:
            await bd.execute("select public.pm_eliminar_plan($1::uuid)", plan)


# ---------------------------------------------------------------------------------------------------------------------
# V-02: la conexión vuelve limpia (misma conexión física)
# ---------------------------------------------------------------------------------------------------------------------
async def test_tras_commit_la_conexion_vuelve_sin_rol_ni_claims(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    antes = await estado_crudo(pool)
    assert_limpia(antes)
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
        dentro = await bd.fetchrow(ESTADO)
    assert dentro is not None
    assert dentro["usuario"] == "authenticated"
    assert dentro["claims"] != ""
    assert dentro["tiempo"] == "8s"
    despues = await estado_crudo(pool)
    assert despues["pid"] == antes["pid"] == dentro["pid"]  # LA MISMA conexión física
    assert_limpia(despues)


@pytest.mark.parametrize(
    "falla",
    [
        RuntimeError("error de la aplicación"),
        asyncpg.UndefinedTableError("no existe"),
    ],
    ids=["excepcion_de_python", "error_de_sql"],
)
async def test_tras_un_error_la_conexion_vuelve_sin_rol_ni_claims(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, falla: Exception
) -> None:
    antes = await estado_crudo(pool)
    with pytest.raises(type(falla)):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
            assert await bd.fetchval("select public.current_rol()") == "admin"
            if isinstance(falla, asyncpg.UndefinedTableError):
                await bd.fetchval("select * from public.tabla_que_no_existe")
            raise falla
    despues = await estado_crudo(pool)
    assert despues["pid"] == antes["pid"]
    assert_limpia(despues)


async def test_tras_un_error_de_sql_dentro_del_contexto_la_conexion_se_puede_reutilizar(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    with pytest.raises(asyncpg.UndefinedTableError):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
            await bd.fetchval("select * from public.tabla_que_no_existe")
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
        assert await bd.fetchval("select public.current_rol()") == "secretario"


async def test_la_proteccion_no_depende_del_reinicio_estandar_de_asyncpg(
    base: BaseDePrueba,
) -> None:
    """Con un pool cuyo ``reset`` NO hace nada, igual no queda rol ni claims: el contexto solo usa ``set local``."""

    async def no_hace_nada(_: Any) -> None:
        return None

    pool = await asyncpg.create_pool(base.url_app, min_size=1, max_size=1, reset=no_hace_nada, statement_cache_size=0)
    assert pool is not None
    try:
        antes = await estado_crudo(pool)
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])):
            pass
        with pytest.raises(RuntimeError):
            async with contexto_de_usuario(pool, sesion_de(base.cuentas["secB"])):
                raise RuntimeError("falla")
        despues = await estado_crudo(pool)
        assert despues["pid"] == antes["pid"]
        assert_limpia(despues)
    finally:
        await pool.close()


async def test_un_pool_sin_reinicio_si_deja_pasar_la_identidad_con_set_config_de_sesion(base: BaseDePrueba) -> None:
    """Prueba de la prueba: la técnica prohibida (``set_config(..., false)``) SÍ contaminaría la conexión siguiente."""

    async def no_hace_nada(_: Any) -> None:
        return None

    pool = await asyncpg.create_pool(base.url_app, min_size=1, max_size=1, reset=no_hace_nada, statement_cache_size=0)
    assert pool is not None
    try:
        async with pool.acquire() as con:
            await con.execute("select set_config('request.jwt.claim.sub', $1, false)", base.cuentas["admin"].id)
        assert (await estado_crudo(pool))["sub"] == base.cuentas["admin"].id  # filtrado: la prueba SÍ lo detecta
    finally:
        await pool.close()


@pytest.mark.parametrize(
    "sentencia",
    [
        "select set_config('request.jwt.claims', '{\"aal\":\"aal2\"}', false)",
        "select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', false)",
        "select set_config('pm.interno', '1', false)",
        "select set_config('req.interno', '1', false)",
        "set role authenticated",
        "create temp table tabla_de_un_usuario (x int)",
        "prepare sentencia_de_un_usuario as select 1",
    ],
    ids=[
        "claims_de_sesion",
        "sub_de_sesion",
        "pm_interno_de_sesion",
        "req_interno_de_sesion",
        "set_role_de_sesion",
        "tabla_temporal",
        "sentencia_preparada",
    ],
)
async def test_el_pool_descarta_una_conexion_contaminada(pool: asyncpg.Pool[asyncpg.Record], sentencia: str) -> None:
    antes = await estado_crudo(pool)
    con = await pool.acquire()
    await con.execute(sentencia)  # error de programación simulado: estado de sesión que no se limpia
    with pytest.raises(ConexionContaminada):
        await pool.release(con)
    despues = await estado_crudo(pool)  # el pool abre una conexión nueva
    assert despues["pid"] != antes["pid"]
    assert_limpia(despues)


async def test_si_el_codigo_deja_estado_de_sesion_dentro_del_contexto_se_descarta_y_se_registra(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="control_entes")
    antes = await estado_crudo(pool)
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
        # set_config de SESIÓN (false) dentro de la transacción: sobrevive al commit y contaminaría al siguiente usuario
        await bd.execute("select set_config('request.jwt.claim.sub', $1, false)", base.cuentas["admin"].id)
    # RS-1: la conexión se devuelve (y se revisa) en segundo plano, después de salir del contexto
    await esperar_devoluciones()
    assert any(getattr(r, "datos", {}).get("motivo") == "contaminada" for r in caplog.records)
    despues = await estado_crudo(pool)
    assert despues["pid"] != antes["pid"]
    assert_limpia(despues)


# ---------------------------------------------------------------------------------------------------------------------
# Defensa durante la transacción
# ---------------------------------------------------------------------------------------------------------------------
async def test_si_el_codigo_cambia_de_rol_dentro_del_contexto_no_se_confirma_nada(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    antes = await conexion_admin.fetchval("select dias_rojo from public.config where id = 1")
    with pytest.raises(IdentidadNoVerificada):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
            await bd.execute("update public.config set dias_rojo = $1 where id = 1", antes + 5)
            await bd.execute("reset role")
    assert await conexion_admin.fetchval("select dias_rojo from public.config where id = 1") == antes
    assert_limpia(await estado_crudo(pool))


async def test_si_el_codigo_cambia_el_usuario_dentro_del_contexto_no_se_confirma_nada(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    antes = await conexion_admin.fetchval("select dias_rojo from public.config where id = 1")
    with pytest.raises(IdentidadNoVerificada):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
            await bd.execute("select set_config('request.jwt.claim.sub', $1, true)", base.cuentas["admin"].id)
            await bd.execute("update public.config set dias_rojo = $1 where id = 1", antes + 5)
    assert await conexion_admin.fetchval("select dias_rojo from public.config where id = 1") == antes


async def test_una_tabla_temporal_de_un_usuario_no_llega_al_siguiente(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    """Hallazgo del validador (2-dic-2026): la tabla temporal sobrevive al RESET ALL; la conexión se descarta."""
    antes = await estado_crudo(pool)
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
        await bd.execute("create temp table copia as select radicado from public.requerimientos")
        assert await bd.fetchval("select count(*) from copia") == 1
    despues = await estado_crudo(pool)
    assert despues["pid"] != antes["pid"]
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["secB"])) as bd:
        assert await bd.fetchval("select to_regclass('pg_temp.copia')::text") is None


async def test_un_commit_del_llamador_detiene_todo_lo_que_viene_despues(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    """Hallazgo del validador (2-dic-2026): un ``commit`` dentro del contexto termina la transacción; lo siguiente
    correría como ce_app fuera de ella. La envoltura lo detecta en esa misma sentencia y no deja ejecutar nada más."""
    with pytest.raises(TransaccionTerminada):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
            await bd.execute("commit")
    with pytest.raises(ErrorContextoBd, match="ya terminó"):
        await bd.fetchval("select 1")
    assert_limpia(await estado_crudo(pool))


async def test_si_el_codigo_enciende_la_marca_interna_de_planes_no_se_confirma_nada(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    with pytest.raises(IdentidadNoVerificada, match="marca interna"):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
            await bd.execute("select set_config('pm.interno', '1', true)")
    assert_limpia(await estado_crudo(pool))


async def test_si_el_codigo_enciende_la_marca_interna_de_requerimientos_no_se_confirma_nada(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Script 39 (H10): ``req.interno`` deja pasar el cierre directo de un requerimiento (``req_cierre_guard``); si el
    código del backend la encendiera, el contexto debe negarse a confirmar y el cambio no debe quedar."""
    antes = await conexion_admin.fetchval("select count(*)::int from public.requerimientos where estado = 'cerrado'")
    id_abierto = await conexion_admin.fetchval("select id from public.requerimientos where estado = 'abierto' limit 1")
    assert id_abierto is not None  # la base de prueba trae requerimientos abiertos (preparar_bd.py)
    cierre_directo = (
        "update public.requerimientos set estado = 'cerrado', orfeo_salida = '2026120700000001',"
        " fecha_cierre = fecha_radicacion where id = $1"
    )
    with pytest.raises(IdentidadNoVerificada, match="marca interna de requerimientos"):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
            await bd.execute("select set_config('req.interno', '1', true)")
            # con la marca, la guarda del cierre (sin PDF) deja pasar el cambio: por eso el contexto no debe confirmar
            assert await bd.execute(cierre_directo, id_abierto) == "UPDATE 1"
    assert (
        await conexion_admin.fetchval("select count(*)::int from public.requerimientos where estado = 'cerrado'")
        == antes
    )
    assert_limpia(await estado_crudo(pool))


async def test_la_conexion_del_usuario_no_sirve_despues_de_salir(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
        pass
    for llamada in (bd.fetch, bd.fetchrow, bd.fetchval, bd.execute):
        with pytest.raises(ErrorContextoBd, match="ya terminó"):
            await llamada("select 1")


async def test_nunca_autocommit_todo_va_en_una_sola_transaccion(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
        a = await bd.fetchval("select now()")
        await asyncio.sleep(0.05)
        b = await bd.fetchval("select now()")
        assert a == b  # now() es el inicio de la transacción: en autocommit cambiaría entre sentencias
        assert await bd.fetchval("select auth.uid()::text") == base.cuentas["admin"].id  # la identidad sigue ahí
        # SAVEPOINT solo existe dentro de un bloque de transacción: en autocommit PostgreSQL lo rechazaría
        assert await bd.execute("savepoint prueba") == "SAVEPOINT"
        assert await bd.execute("release savepoint prueba") == "RELEASE"


async def test_las_escrituras_se_confirman_y_se_deshacen_segun_el_resultado(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    original = await conexion_admin.fetchval("select dias_rojo from public.config where id = 1")
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
        assert await bd.execute("update public.config set dias_rojo = $1 where id = 1", original + 1) == "UPDATE 1"
    assert await conexion_admin.fetchval("select dias_rojo from public.config where id = 1") == original + 1
    with pytest.raises(RuntimeError):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])) as bd:
            await bd.execute("update public.config set dias_rojo = $1 where id = 1", original + 9)
            raise RuntimeError("falla después de escribir")
    assert await conexion_admin.fetchval("select dias_rojo from public.config where id = 1") == original + 1
    # un secretario NO puede cambiar la configuración: la RLS decide, como con la Data API
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:
        assert await bd.execute("update public.config set dias_rojo = $1 where id = 1", original + 9) == "UPDATE 0"
    await conexion_admin.execute("update public.config set dias_rojo = $1 where id = 1", original)


async def test_solo_lectura_impide_escribir(pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba) -> None:
    with pytest.raises(asyncpg.ReadOnlySQLTransactionError):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"]), solo_lectura=True) as bd:
            assert await bd.fetchval("select count(*) from public.requerimientos") == 2
            await bd.execute("update public.config set dias_rojo = 1 where id = 1")
    # y si la aplicación atrapa el error de SQL, igual no se confirma nada
    with pytest.raises(TransaccionAbortada):
        async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"]), solo_lectura=True) as bd:
            with pytest.raises(asyncpg.ReadOnlySQLTransactionError):
                await bd.execute("update public.config set dias_rojo = 1 where id = 1")


# ---------------------------------------------------------------------------------------------------------------------
# V-05: tiempo máximo por sentencia, local a la transacción
# ---------------------------------------------------------------------------------------------------------------------
async def test_el_tiempo_maximo_por_sentencia_corta_la_consulta_y_es_local(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    sesion = sesion_de(base.cuentas["admin"])
    with pytest.raises(asyncpg.QueryCanceledError):
        async with contexto_de_usuario(pool, sesion, timeout_sentencia_ms=200) as bd:
            assert await bd.fetchval("show statement_timeout") == "200ms"
            await bd.fetchval("select pg_sleep(3)")
    assert (await estado_crudo(pool))["tiempo"] == "0"  # vuelve al valor del servidor
    async with contexto_de_usuario(pool, sesion) as bd:
        assert await bd.fetchval("show statement_timeout") == "8s"  # valor por defecto (provisional, P-14)


# ---------------------------------------------------------------------------------------------------------------------
# Concurrencia y pool
# ---------------------------------------------------------------------------------------------------------------------
async def test_usuarios_simultaneos_no_se_mezclan(base: BaseDePrueba) -> None:
    pool = await crear_pool(base.url_app, min_size=2, max_size=4)
    esperado = {"admin": 2, "alcalde": 2, "ci": 2, "secA": 1, "enlA": 1, "secB": 1, "inactivo": 0}

    async def uno(clave: str) -> tuple[str, int, str | None]:
        async with contexto_de_usuario(pool, sesion_de(base.cuentas[clave])) as bd:
            await bd.fetchval("select pg_sleep(0.1)")  # fuerza que las transacciones se solapen
            n = await bd.fetchval("select count(*) from public.requerimientos")
            rol = await bd.fetchval("select public.current_rol()")
            assert await bd.fetchval("select auth.uid()::text") == base.cuentas[clave].id
            return clave, n, rol

    try:
        resultados = await asyncio.gather(*(uno(c) for c in list(esperado) * 3))
    finally:
        await pool.close()
    for clave, n, _ in resultados:
        assert n == esperado[clave], clave


async def test_un_pool_saturado_responde_bd_no_disponible_sin_colgarse(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["admin"])):
        with pytest.raises(BdNoDisponible):
            async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"]), espera_s=0.2):
                pytest.fail("no debió conseguir conexión")
    async with contexto_de_usuario(pool, sesion_de(base.cuentas["secA"])) as bd:  # y se recupera
        assert await bd.fetchval("select public.current_rol()") == "secretario"


async def test_el_pool_no_arranca_con_un_rol_privilegiado_ni_con_otro_rol(base: BaseDePrueba) -> None:
    with pytest.raises(ConexionNoPermitida):
        await crear_pool(base.url_admin, min_size=1, max_size=1)  # postgres: superusuario
    with pytest.raises(ConexionNoPermitida):
        await crear_pool(base.url_app, rol_de_conexion="otro_rol", min_size=1, max_size=1)


# ---------------------------------------------------------------------------------------------------------------------
# V-09 / script 36: las funciones con rol nulo rechazan sin usuario y con sesión sin rol
# ---------------------------------------------------------------------------------------------------------------------
async def test_cerrar_requerimiento_y_pm_enviar_formulacion_rechazan_sin_usuario(
    pool: asyncpg.Pool[asyncpg.Record],
) -> None:
    """Como ``authenticated`` sin usuario fijado (el contexto nunca lo permite, pero la base debe resistir)."""
    async with pool.acquire() as con:
        for llamada, mensaje in (
            (
                "select public.cerrar_requerimiento(gen_random_uuid(), '00000000000000', public.hoy_colombia())",
                "Tu rol no puede registrar respuestas ORFEO",
            ),
            (
                "select public.pm_enviar_formulacion('00000000-0000-4000-8000-0000000000c1'::uuid)",
                "Solo la dependencia responsable del hallazgo envía su formulación",
            ),
        ):
            with pytest.raises(asyncpg.RaiseError, match=mensaje):
                async with con.transaction():
                    await con.execute("set local role authenticated")
                    await con.execute(llamada)


async def test_cerrar_requerimiento_y_pm_enviar_formulacion_rechazan_a_un_admin_sin_aal2(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    sesion = sesion_de(base.cuentas["admin"], "aal1")
    async with contexto_de_usuario(pool, sesion) as bd:
        assert await bd.fetchval("select public.current_rol()") is None
        assert await bd.fetchval("select id from public.requerimientos limit 1") is None  # la RLS tampoco le deja ver
    with pytest.raises(asyncpg.RaiseError, match="Tu rol no puede registrar respuestas ORFEO"):
        async with contexto_de_usuario(pool, sesion) as bd:
            await bd.execute(
                "select public.cerrar_requerimiento(gen_random_uuid(), '00000000000000', public.hoy_colombia())"
            )
    with pytest.raises(asyncpg.RaiseError, match="Solo la dependencia responsable"):
        async with contexto_de_usuario(pool, sesion) as bd:
            await bd.execute("select public.pm_enviar_formulacion('00000000-0000-4000-8000-0000000000c1'::uuid)")


async def test_la_cadena_de_auditoria_sigue_integra_y_firma_con_el_usuario_real(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    admin = base.cuentas["admin"]
    ultimo = await conexion_admin.fetchval("select coalesce(max(id), 0) from public.audit_log")
    async with contexto_de_usuario(pool, sesion_de(admin)) as bd:
        await bd.execute(ACTUALIZAR_ASUNTO)
        fila = await bd.fetchrow("select ok, total, primer_id_roto from public.verificar_cadena_auditoria()")
    assert fila is not None
    assert fila["ok"] is True
    nuevos = await conexion_admin.fetch("select usuario from public.audit_log where id > $1", ultimo)
    assert [n["usuario"] for n in nuevos] == [admin.id]  # firma con el id real, no con «sistema»
    await conexion_admin.execute(RESTAURAR_ASUNTO)
    async with contexto_de_usuario(pool, sesion_de(admin)) as bd:
        fila = await bd.fetchrow("select ok from public.verificar_cadena_auditoria()")
    assert fila is not None
    assert fila["ok"] is True


async def test_el_pool_no_arranca_si_el_rol_esperado_es_superusuario_o_tiene_bypassrls(
    base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Hallazgo del validador (2-dic-2026): la prueba anterior fallaba antes por el NOMBRE del rol, así que quitar la
    revisión de privilegios de ``core/bd.py`` no hacía fallar ninguna prueba. Aquí el nombre coincide."""
    with pytest.raises(ConexionNoPermitida, match="superusuario"):
        await crear_pool(base.url_admin, rol_de_conexion="postgres", min_size=1, max_size=1)
    await conexion_admin.execute("alter role ce_app bypassrls")
    try:
        with pytest.raises(ConexionNoPermitida, match="BYPASSRLS"):
            await crear_pool(base.url_app, min_size=1, max_size=1)
    finally:
        await conexion_admin.execute("alter role ce_app nobypassrls")
