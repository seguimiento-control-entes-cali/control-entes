"""B-43 (parte de base de datos): el rol ce_app y el contexto del backend contra ``control-entes-prueba`` REAL.

Todo es de SOLO LECTURA: cada prueba lee el catálogo o abre una transacción ``readonly`` que no escribe nada. El
usuario de las pruebas es un identificador inventado al azar (no existe en ``auth.users``): la RLS no le deja ver nada.
Nunca corre contra producción (``guardas.py`` lo impide antes de conectar). Qué se comprueba (por verificar hasta que
el flujo manual corra en verde; docs/backend/PLAN_CONSTRUCCION.md, B-43):

* el pooler compartido en modo transacción entrega la sesión como ``ce_app`` y sin privilegios de más;
* sin cambiar de rol, ce_app no lee tablas ni ejecuta funciones security definer (scripts 37 y 45);
* ce_app solo puede cambiarse a ``authenticated``;
* dentro de una transacción, ``set local`` de los claims + ``set local role authenticated`` funcionan por el pooler y
  ``auth.uid()`` de Supabase devuelve el usuario fijado (la definición real de ``auth.uid()``, punto 4 de los hallazgos
  del bloque B1 en PLAN_CONSTRUCCION);
* el pool y ``contexto_de_usuario`` del backend (``core/bd.py``, ``core/contexto_bd.py``) funcionan por el pooler,
  incluida la reutilización de la conexión (``DISCARD ALL`` al devolverla).
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta

import asyncpg
import pytest

from control_entes.core.bd import crear_pool
from control_entes.core.contexto_bd import contexto_de_usuario
from control_entes.core.sesion import Sesion

pytestmark = pytest.mark.anyio


async def test_el_pooler_entrega_la_sesion_como_ce_app_sin_privilegios(
    conexion_real: asyncpg.Connection[asyncpg.Record],
) -> None:
    fila = await conexion_real.fetchrow(
        "select current_user::text as usuario, session_user::text as sesion,"
        " current_setting('server_version_num')::int as version,"
        " r.rolsuper, r.rolbypassrls, r.rolinherit"
        " from pg_roles r where r.rolname = current_user"
    )
    assert fila is not None
    assert (fila["usuario"], fila["sesion"]) == ("ce_app", "ce_app")
    assert fila["version"] >= 170000  # producción y prueba: 17.11 (CLAUDE.md)
    assert (fila["rolsuper"], fila["rolbypassrls"], fila["rolinherit"]) == (False, False, False)


async def test_los_parametros_funcionan_sin_sentencias_preparadas(
    conexion_real: asyncpg.Connection[asyncpg.Record],
) -> None:
    """El pooler en modo transacción no admite sentencias preparadas (docs de Supabase): statement_cache_size=0."""
    for n in range(5):
        assert await conexion_real.fetchval("select $1::int + 1", n) == n + 1


async def test_sin_cambiar_de_rol_no_lee_tablas_ni_ejecuta_funciones_privilegiadas(
    conexion_real: asyncpg.Connection[asyncpg.Record],
) -> None:
    for consulta in (
        "select count(*) from public.requerimientos",
        "select count(*) from public.profiles",
        "select count(*) from auth.users",
        "select public.current_rol()",
        "select public.org_oficial('x')",
    ):
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await conexion_real.fetchval(consulta)


async def test_solo_puede_cambiarse_a_authenticated(conexion_real: asyncpg.Connection[asyncpg.Record]) -> None:
    async with conexion_real.transaction(readonly=True):
        await conexion_real.execute("set local role authenticated")
        assert await conexion_real.fetchval("select current_user::text") == "authenticated"
    for rol in ("anon", "service_role", "postgres", "authenticator"):
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            async with conexion_real.transaction(readonly=True):
                await conexion_real.execute(f"set local role {rol}")  # nombres fijos de esta prueba


async def test_como_authenticated_auth_uid_devuelve_el_usuario_fijado_y_la_rls_no_deja_ver_nada(
    conexion_real: asyncpg.Connection[asyncpg.Record],
) -> None:
    sub = str(uuid.uuid4())  # inventado: no existe en auth.users
    claims = json.dumps({"sub": sub, "role": "authenticated", "aal": "aal2"})
    async with conexion_real.transaction(readonly=True):
        await conexion_real.fetchval(
            "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
            claims,
            sub,
        )
        await conexion_real.execute("set local role authenticated")
        assert await conexion_real.fetchval("select auth.uid()::text") == sub
        assert await conexion_real.fetchval("select public.current_rol()") is None
        assert await conexion_real.fetchval("select count(*) from public.requerimientos") == 0
    # fuera de la transacción, todo vuelve a ce_app y sin claims (alcance local)
    assert await conexion_real.fetchval("select current_user::text") == "ce_app"
    assert (await conexion_real.fetchval("select current_setting('request.jwt.claim.sub', true)")) in (None, "")


async def test_el_pool_y_el_contexto_del_backend_funcionan_por_el_pooler(url_prueba_real: str) -> None:
    pool = await crear_pool(url_prueba_real, min_size=1, max_size=1)
    try:
        for _ in range(3):  # la misma conexión se devuelve (DISCARD ALL) y se reutiliza
            sub = str(uuid.uuid4())
            sesion = Sesion(sub=sub, aal="aal2", vence=datetime.now(UTC) + timedelta(minutes=5))
            async with contexto_de_usuario(pool, sesion, solo_lectura=True, revisar_sql=False) as bd:
                assert await bd.fetchval("select auth.uid()::text") == sub
                assert await bd.fetchval("select current_user::text") == "authenticated"
    finally:
        await pool.close()
