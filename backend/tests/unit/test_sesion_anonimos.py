"""Observación O1 del validador de B-23 (5-dic-2026): las sesiones ANÓNIMAS de Supabase se rechazan.

Supabase da el rol ``authenticated`` también a los usuarios anónimos y los distingue con el claim ``is_anonymous``
(https://supabase.com/docs/guides/auth/auth-anonymous). La regla vive en ``core/sesion.sesion_desde_claims``, que usan
los dos caminos del verificador real (``core/supabase_auth.py``) y el verificador simulado de las pruebas.
Sin la regla, las pruebas de «rechaza» de este archivo fallan (demostrado al quitarla; ver el informe de B-24).
"""

from __future__ import annotations

import time
import uuid
from typing import Any

import pytest

from control_entes.core.sesion import TokenInvalido, sesion_desde_claims
from tests.ayudas_auth import RedFalsa, claims_validos, config_auth, par_ec

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def _claims(**extra: Any) -> dict[str, Any]:
    return {"sub": str(uuid.uuid4()), "exp": int(time.time()) + 600, "aal": "aal2", **extra}


@pytest.mark.parametrize("valor", [True, "true", 1, None, "false", 0, [], {}])
def test_rechaza_is_anonymous_que_no_sea_exactamente_false(valor: object) -> None:
    with pytest.raises(TokenInvalido, match="anónimas"):
        sesion_desde_claims(_claims(is_anonymous=valor))


def test_acepta_is_anonymous_false_y_el_token_sin_ese_claim() -> None:
    assert sesion_desde_claims(_claims(is_anonymous=False)).aal == "aal2"
    assert sesion_desde_claims(_claims()).aal == "aal2"


async def test_el_verificador_real_rechaza_un_token_anonimo_bien_firmado() -> None:
    from control_entes.core.supabase_auth import VerificadorSupabase

    par = par_ec()
    verificador = VerificadorSupabase(config_auth(), RedFalsa(jwks=[par.jwk]))
    assert (await verificador.verificar(par.firmar(claims_validos(is_anonymous=False)))).aal == "aal2"
    with pytest.raises(TokenInvalido):
        await verificador.verificar(par.firmar(claims_validos(is_anonymous=True)))
