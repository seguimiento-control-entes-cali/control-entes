"""B-23 de punta a punta contra PostgreSQL de PRUEBA: token ficticio firmado -> ``VerificadorSupabase`` -> ``Sesion`` ->
``contexto_de_usuario`` -> lo que la base ve (``auth.uid()``, ``current_rol()``, ``request.jwt.claims``).

El JWKS es falso y local (``RedFalsa``); ninguna llamada sale del equipo. Se omite si falta ``cryptography`` o la base.
"""

from __future__ import annotations

import json
import uuid

import asyncpg
import pytest

pytest.importorskip("cryptography", reason="falta cryptography (pyjwt[crypto]): ver DISENO_BACKEND.md §14.8")

from control_entes.core.contexto_bd import contexto_de_usuario
from control_entes.core.sesion import TokenInvalido
from control_entes.core.supabase_auth import VerificadorSupabase
from tests.ayudas_auth import ParDeClaves, RedFalsa, claims_validos, config_auth, par_ec
from tests.integracion.preparar_bd import BaseDePrueba

pytestmark = pytest.mark.anyio


def verificador() -> tuple[VerificadorSupabase, ParDeClaves]:
    par = par_ec()
    return VerificadorSupabase(config_auth(), RedFalsa(jwks=[par.jwk])), par


async def test_el_token_verificado_llega_a_la_base_con_el_usuario_y_el_rol_correctos(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba
) -> None:
    v, par = verificador()
    cuenta = base.cuentas["admin"]
    token = par.firmar(claims_validos(sub=cuenta.id, aal="aal2"))
    sesion = await v.verificar(token)
    async with contexto_de_usuario(pool, sesion) as bd:
        assert await bd.fetchval("select auth.uid()::text") == cuenta.id
        assert await bd.fetchval("select public.current_rol()") == "admin"
        assert await bd.fetchval("select current_user") == "authenticated"
        claims = json.loads(await bd.fetchval("select current_setting('request.jwt.claims')"))
    assert claims["sub"] == cuenta.id
    assert claims["role"] == "authenticated"
    assert claims["aal"] == "aal2"
    assert claims["email"] == "ficticio@example.test"  # el payload completo viaja (V-05)


@pytest.mark.parametrize("aal", ["aal1", None, "aal3"])
async def test_admin_sin_aal2_en_el_token_no_tiene_rol_en_la_base(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, aal: str | None
) -> None:
    v, par = verificador()
    cuenta = base.cuentas["admin"]
    sesion = await v.verificar(par.firmar(claims_validos(sub=cuenta.id, aal=aal)))
    assert sesion.aal == "aal1"
    async with contexto_de_usuario(pool, sesion) as bd:
        assert await bd.fetchval("select public.current_rol()") is None  # la regla del script 27 sigue en la base


async def test_un_token_falso_no_llega_nunca_a_la_base() -> None:
    """El verificador falla ANTES de que exista una ``Sesion``: no hay nada con qué pedir una conexión."""
    v, _ = verificador()
    intruso = par_ec("ec-1")
    for cambios in ({}, {"sub": ""}, {"role": "service_role"}, {"sub": str(uuid.uuid4()).upper() + "x"}):
        with pytest.raises(TokenInvalido):
            await v.verificar(intruso.firmar(claims_validos(**cambios)))
