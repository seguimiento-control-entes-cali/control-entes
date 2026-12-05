"""B-23: lo que se puede probar SIN ``cryptography`` (forma del token, algoritmos prohibidos, claims, respaldo de Auth).

Los tokens son ficticios; el respaldo se prueba con un ``Descargador`` falso (``tests/ayudas_auth.py``). Nada toca
Supabase.
Las pruebas con firmas ES256/RS256 están en ``test_supabase_auth_firmas.py`` (se omiten si falta ``cryptography``).
"""

from __future__ import annotations

import asyncio
import time
import uuid
from typing import Any

import pytest

from control_entes.core.sesion import AutenticacionNoDisponible, Sesion, TokenInvalido, TokenVencido
from control_entes.core.supabase_auth import VerificadorSupabase
from tests.ayudas_auth import (
    SECRETO_HS256_FICTICIO,
    RedFalsa,
    Reloj,
    claims_validos,
    config_auth,
    token_hs256,
    token_manual,
)

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def verificador(red: RedFalsa, reloj: Reloj | None = None, **cambios: Any) -> VerificadorSupabase:
    return VerificadorSupabase(config_auth(**cambios), red, reloj or Reloj())


async def acepta(v: VerificadorSupabase, token: str) -> Sesion:
    """El token se acepta: devuelve la sesión (y comprueba que trae un usuario)."""
    sesion = await v.verificar(token)
    assert sesion.sub
    return sesion


async def rechaza(v: VerificadorSupabase, token: object, tipo: type[Exception] = TokenInvalido) -> None:
    with pytest.raises(tipo):
        await v.verificar(token)  # type: ignore[arg-type]


# --- forma del token y algoritmos prohibidos: ni siquiera se pide el JWKS --------------------------------------------


@pytest.mark.parametrize(
    "token",
    ["", " ", "abc", "a.b", "a.b.c.d", "..", "a..c", ".b.c", "ñ.ñ.ñ", "a.b.c" + "x" * 9000, None, 123, b"a.b.c"],
)
async def test_tokens_mal_formados_se_rechazan_sin_tocar_la_red(token: object) -> None:
    red = RedFalsa()
    await rechaza(verificador(red), token)
    assert red.llamadas_jwks == 0
    assert red.llamadas_auth == 0


async def test_alg_none_se_rechaza_con_y_sin_firma() -> None:
    red = RedFalsa()
    v = verificador(red)
    for algoritmo in ("none", "None", "NONE", "nonE"):
        await rechaza(v, token_manual({"alg": algoritmo, "typ": "JWT", "kid": "k"}, claims_validos()))
        await rechaza(v, token_manual({"alg": algoritmo, "typ": "JWT"}, claims_validos(), b"firma"))
    assert red.llamadas_jwks == 0


@pytest.mark.parametrize(
    "algoritmo", ["HS256", "HS384", "HS512", "RS512", "ES512", "PS256", "EdDSA", "", None, 5, ["ES256"]]
)
async def test_algoritmos_fuera_de_la_lista_blanca_se_rechazan(algoritmo: object) -> None:
    red = RedFalsa()
    token = token_manual({"alg": algoritmo, "kid": "k"}, claims_validos(), b"x")
    await rechaza(verificador(red), token)
    assert red.llamadas_jwks == 0  # con el respaldo apagado, ni siquiera se pregunta por las claves


@pytest.mark.parametrize("encabezado", ["crit", "jku", "jwk", "x5u", "x5c"])
async def test_encabezados_que_traen_la_clave_o_la_direccion_se_rechazan(encabezado: str) -> None:
    red = RedFalsa()
    token = token_manual(
        {"alg": "ES256", "kid": "k", encabezado: ["exp"] if encabezado == "crit" else "x"}, claims_validos(), b"x"
    )
    await rechaza(verificador(red), token)
    assert red.llamadas_jwks == 0


@pytest.mark.parametrize("kid", [None, "", 5, "a b", "a/b", "x" * 129, "ñ", "k;drop", "../../etc"])
async def test_kid_ausente_o_raro_se_rechaza_sin_tocar_la_red(kid: object) -> None:
    red = RedFalsa()
    encabezado: dict[str, Any] = {"alg": "ES256"}
    if kid is not None:
        encabezado["kid"] = kid
    await rechaza(verificador(red), token_manual(encabezado, claims_validos(), b"x"))
    assert red.llamadas_jwks == 0


# --- JWKS ilegible, caído o vacío ----------------------------------------------------------------------------------


async def test_jwks_caido_en_frio_da_503_y_no_martilla() -> None:
    red = RedFalsa(jwks_caido=True)
    reloj = Reloj()
    v = verificador(red, reloj)
    token = token_manual({"alg": "ES256", "kid": "k"}, claims_validos(), b"x")
    for _ in range(50):
        await rechaza(v, token, AutenticacionNoDisponible)
    assert red.llamadas_jwks == 1  # los 49 siguientes caen dentro de la espera mínima
    reloj.t += 31
    await rechaza(v, token, AutenticacionNoDisponible)
    assert red.llamadas_jwks == 2


@pytest.mark.parametrize(
    "cuerpo", [b"", b"no es json", b"[]", b'{"keys": 5}', b"{}", b'{"keys": "x"}', b"\xff\xfe", b'"hola"', b"null"]
)
async def test_jwks_con_basura_se_trata_como_caido(cuerpo: bytes) -> None:
    red = RedFalsa(jwks_cuerpo=cuerpo)
    token = token_manual({"alg": "ES256", "kid": "k"}, claims_validos(), b"x")
    await rechaza(verificador(red), token, AutenticacionNoDisponible)


async def test_jwks_con_error_http_se_trata_como_caido() -> None:
    for estado in (404, 500, 503, 302):
        red = RedFalsa(jwks_estado=estado)
        token = token_manual({"alg": "ES256", "kid": "k"}, claims_validos(), b"x")
        await rechaza(verificador(red), token, AutenticacionNoDisponible)


async def test_claves_simetricas_y_privadas_del_jwks_se_descartan() -> None:
    """Un JWKS con una clave ``oct`` (secreto compartido) o con material privado (``d``) no entrega ninguna clave."""
    red = RedFalsa(
        jwks=[
            {"kty": "oct", "kid": "k1", "alg": "HS256", "k": "c2VjcmV0bw"},
            {"kty": "EC", "crv": "P-256", "kid": "k2", "x": "AAAA", "y": "AAAA", "d": "AAAA"},
            "no es un objeto",
            {"kty": "RSA", "kid": "k3", "use": "enc", "n": "AQAB", "e": "AQAB"},
            {"kid": "sin-kty"},
        ]
    )
    v = verificador(red)
    assert await v.almacen.sin_claves_asimetricas() is True
    await rechaza(v, token_manual({"alg": "ES256", "kid": "k1"}, claims_validos(), b"x"))
    assert red.llamadas_jwks == 1  # recién cargado: un ``kid`` desconocido no justifica otra descarga


async def test_kid_desconocido_renueva_una_vez_y_no_martilla() -> None:
    """Mil tokens con mil ``kid`` falsos: una descarga al empezar, una más por kid desconocido, y nada más en 30 s."""
    red = RedFalsa(jwks=[])
    reloj = Reloj()
    v = verificador(red, reloj)
    for i in range(1000):
        await rechaza(v, token_manual({"alg": "ES256", "kid": f"falso-{i}"}, claims_validos(), b"x"))
    assert red.llamadas_jwks == 1  # la carga en frío; las demás caen dentro de la espera mínima de 30 s
    reloj.t += 31
    for i in range(1000):
        await rechaza(v, token_manual({"alg": "ES256", "kid": f"otro-{i}"}, claims_validos(), b"x"))
    assert red.llamadas_jwks == 2


async def test_arranque_en_frio_concurrente_comparte_una_sola_descarga() -> None:
    red = RedFalsa()
    red.pausa = asyncio.Event()
    v = verificador(red)
    token = token_manual({"alg": "ES256", "kid": "k"}, claims_validos(), b"x")

    async def intento() -> str:
        try:
            await v.verificar(token)
        except TokenInvalido:
            return "invalido"
        return "ok"

    tareas = [asyncio.create_task(intento()) for _ in range(30)]
    await asyncio.sleep(0.05)
    assert red.llamadas_jwks == 1  # las 30 esperan la misma descarga
    red.pausa.set()
    assert set(await asyncio.gather(*tareas)) == {"invalido"}
    assert red.llamadas_jwks == 1  # kid desconocido, pero la espera mínima ya corre


# --- respaldo: preguntar a Auth con caché corta ----------------------------------------------------------------------


def hs256(**cambios: Any) -> str:
    return token_hs256(SECRETO_HS256_FICTICIO, claims_validos(**cambios))


async def test_hs256_sin_respaldo_se_rechaza() -> None:
    red = RedFalsa(jwks=[])
    await rechaza(verificador(red), hs256())
    assert red.llamadas_auth == 0


async def test_proyecto_con_secreto_heredado_usa_el_respaldo_y_lo_guarda_en_cache() -> None:
    red = RedFalsa(jwks=[])  # JWKS vacío: el proyecto aún firma con el secreto compartido
    reloj = Reloj()
    v = verificador(red, reloj, modo="jwks_con_respaldo")
    sub = str(uuid.uuid4())
    token = hs256(sub=sub, aal="aal2")
    sesion = await v.verificar(token)
    assert sesion.sub == sub
    assert sesion.aal == "aal2"
    assert red.llamadas_auth == 1
    # se manda el token y la clave publicable, nunca otra cosa
    enviado = red.cabeceras_auth[0]
    assert enviado["Authorization"] == f"Bearer {token}"
    assert enviado["apikey"].startswith("sb_publishable_")
    # la segunda vez sale de la caché
    assert (await v.verificar(token)).sub == sub
    assert red.llamadas_auth == 1
    # tras 31 s la caché ya no vale y se pregunta de nuevo
    reloj.t += 31
    await v.verificar(token)
    assert red.llamadas_auth == 2


async def test_respaldo_rechaza_si_auth_dice_que_no() -> None:
    for estado in (401, 403):
        red = RedFalsa(jwks=[], auth_estado=estado)
        await rechaza(verificador(red, modo="jwks_con_respaldo"), hs256())


async def test_respaldo_da_503_si_auth_falla_o_no_responde() -> None:
    red = RedFalsa(jwks=[], auth_caido=True)
    await rechaza(verificador(red, modo="jwks_con_respaldo"), hs256(), AutenticacionNoDisponible)
    for estado in (500, 502, 429):
        red = RedFalsa(jwks=[], auth_estado=estado)
        await rechaza(verificador(red, modo="jwks_con_respaldo"), hs256(), AutenticacionNoDisponible)


@pytest.mark.parametrize("usuario", [{"id": "otro"}, {}, [], "texto", {"id": str(uuid.uuid4())}, 5])
async def test_respaldo_exige_que_auth_devuelva_el_mismo_usuario(usuario: Any) -> None:
    red = RedFalsa(jwks=[], auth_usuario=usuario)
    await rechaza(verificador(red, modo="jwks_con_respaldo"), hs256())


async def test_respaldo_revisa_los_mismos_claims_que_el_camino_local_y_antes_de_preguntar() -> None:
    """Aunque Auth diga 200, un token ``service_role`` o de otra audiencia o emisor no pasa (ni cuesta una llamada)."""
    for cambios in (
        {"role": "service_role"},
        {"role": "anon"},
        {"aud": "anon"},
        {"iss": "https://otro.example/auth/v1"},
    ):
        red = RedFalsa(jwks=[])
        await rechaza(verificador(red, modo="jwks_con_respaldo"), hs256(**cambios))
        assert red.llamadas_auth == 0
    red = RedFalsa(jwks=[])
    await rechaza(verificador(red, modo="jwks_con_respaldo"), hs256(sub=""))
    assert red.llamadas_auth == 0


async def test_respaldo_no_gasta_una_llamada_en_un_token_vencido() -> None:
    red = RedFalsa(jwks=[])
    with pytest.raises(TokenInvalido) as e:
        await verificador(red, modo="jwks_con_respaldo").verificar(hs256(exp=int(time.time()) - 5))
    assert not isinstance(e.value, TokenVencido)  # sin firma comprobada no se confirma que «venció»
    assert red.llamadas_auth == 0


async def test_respaldo_se_satura_con_503_sin_esperar() -> None:
    """Más de 8 consultas simultáneas a Auth: la 9.ª recibe 503 al instante (no se encola)."""
    red = RedFalsa(jwks=[])
    liberar = asyncio.Event()
    original = red.__call__

    async def lenta(url: str, cabeceras: Any, timeout_s: float, max_bytes: int) -> Any:
        if url.endswith("/user"):
            await liberar.wait()
        return await original(url, cabeceras, timeout_s, max_bytes)

    v = VerificadorSupabase(config_auth(modo="jwks_con_respaldo"), lenta, Reloj())
    tareas = [asyncio.create_task(v.verificar(hs256())) for _ in range(8)]
    await asyncio.sleep(0.05)
    await rechaza(v, hs256(), AutenticacionNoDisponible)
    liberar.set()
    sesiones = await asyncio.gather(*tareas)
    assert len(sesiones) == 8


async def test_cache_del_respaldo_tiene_tope_de_entradas(monkeypatch: pytest.MonkeyPatch) -> None:
    from control_entes.core import supabase_auth

    monkeypatch.setattr(supabase_auth, "MAXIMO_ENTRADAS_CACHE", 5)
    red = RedFalsa(jwks=[])
    v = verificador(red, modo="jwks_con_respaldo")
    for _ in range(20):
        await v.verificar(hs256())
    assert len(v._cache) <= 5


# --- claims (misma implementación en los dos caminos; se prueban por el respaldo, sin cryptography) -----------------


def con_respaldo(**cambios: Any) -> VerificadorSupabase:
    return verificador(RedFalsa(jwks=[]), modo="jwks_con_respaldo", **cambios)


@pytest.mark.parametrize(
    "cambios",
    [
        {"iss": "https://otro.example/auth/v1"},
        {"iss": None},
        {"aud": "otra"},
        {"aud": None},
        {"aud": ["anon", "otra"]},
        {"aud": 5},
        {"role": "anon"},
        {"role": "service_role"},
        {"role": None},
        {"role": ["authenticated"]},
        {"iat": None},
        {"iat": "ahora"},
        {"iat": True},
        {"iat": int(time.time()) + 3600},
        {"nbf": int(time.time()) + 3600},
        {"nbf": "x"},
        {"sub": None},
        {"sub": ""},
        {"sub": "no-es-uuid"},
        {"sub": "00000000-0000-0000-0000-000000000000"},
        {"sub": "{" + str(uuid.uuid4()) + "}"},
        {"sub": str(uuid.uuid4()).replace("-", "")},
        {"sub": 12345},
        {"exp": None},
        {"exp": "mañana"},
        {"exp": True},
        {"exp": float("nan")},
    ],
)
async def test_claims_invalidos_se_rechazan(cambios: dict[str, Any]) -> None:
    v = con_respaldo()
    token = token_hs256(SECRETO_HS256_FICTICIO, claims_validos(**cambios))
    with pytest.raises(TokenInvalido) as e:
        await v.verificar(token)
    assert not isinstance(e.value, TokenVencido)


async def test_audiencia_en_lista_que_la_contiene_se_acepta() -> None:
    v = con_respaldo()
    assert (await v.verificar(token_hs256(SECRETO_HS256_FICTICIO, claims_validos(aud=["authenticated", "x"])))).aal


async def test_tolerancia_solo_para_nbf_e_iat_y_nunca_para_exp() -> None:
    ahora = int(time.time())
    v = con_respaldo(tolerancia_s=30)
    # nbf e iat unos segundos en el futuro (reloj del servidor atrasado) se toleran
    await acepta(v, token_hs256(SECRETO_HS256_FICTICIO, claims_validos(nbf=ahora + 10, iat=ahora + 10)))
    # fuera de la tolerancia, no
    await rechaza(v, token_hs256(SECRETO_HS256_FICTICIO, claims_validos(nbf=ahora + 60)))
    await rechaza(v, token_hs256(SECRETO_HS256_FICTICIO, claims_validos(iat=ahora + 60)))


@pytest.mark.parametrize("aal", ["aal1", "aal2", None, "aal3", "", 2, ["aal2"]])
async def test_aal_se_toma_del_token_y_lo_desconocido_es_aal1(aal: object) -> None:
    v = con_respaldo()
    sesion = await v.verificar(token_hs256(SECRETO_HS256_FICTICIO, claims_validos(aal=aal)))
    assert sesion.aal == ("aal2" if aal == "aal2" else "aal1")


async def test_sesion_conserva_el_payload_completo_para_la_base() -> None:
    v = con_respaldo()
    claims = claims_validos(extra="dato")
    sesion = await v.verificar(token_hs256(SECRETO_HS256_FICTICIO, claims))
    assert sesion.claims["extra"] == "dato"
    assert sesion.claims["sub"] == claims["sub"]


async def test_sub_en_mayusculas_se_normaliza() -> None:
    v = con_respaldo()
    sub = str(uuid.uuid4())
    sesion = await v.verificar(token_hs256(SECRETO_HS256_FICTICIO, claims_validos(sub=sub.upper())))
    assert sesion.sub == sub


def test_no_se_crea_un_verificador_real_con_el_modo_apagado() -> None:
    with pytest.raises(ValueError, match="apagado"):
        VerificadorSupabase(config_auth(modo="apagado"))
