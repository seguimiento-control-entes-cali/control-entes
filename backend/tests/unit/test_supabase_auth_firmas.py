"""B-23: verificación de firmas ES256 y RS256 con un JWKS falso (tokens y claves ficticios, generados en la prueba).

``cryptography`` es dependencia de ejecución desde el 5-dic-2026 (``pyjwt[crypto]`` en ``pyproject.toml``, aprobada por
Erika): estas pruebas ya NO se omiten; si faltara, fallan al importar (nunca pasan en silencio). Nada toca Supabase
ni la red.
"""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from typing import Any

import pytest
from jwt.warnings import InsecureKeyLengthWarning

from control_entes.core.sesion import AutenticacionNoDisponible, Sesion, TokenInvalido, TokenVencido
from control_entes.core.supabase_auth import VerificadorSupabase
from tests.ayudas_auth import (
    RedFalsa,
    Reloj,
    claims_validos,
    config_auth,
    par_ec,
    par_rsa,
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


async def rechaza(v: VerificadorSupabase, token: str, tipo: type[Exception] = TokenInvalido) -> None:
    with pytest.raises(tipo) as e:
        await v.verificar(token)
    if tipo is TokenInvalido:
        assert not isinstance(e.value, TokenVencido), "se esperaba «inválido», no «vencido»"


# --- el camino feliz ------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("fabrica", [par_ec, par_rsa])
async def test_token_con_firma_valida_da_la_sesion(fabrica: Any) -> None:
    par = fabrica()
    red = RedFalsa(jwks=[par.jwk])
    sub = str(uuid.uuid4())
    claims = claims_validos(sub=sub, aal="aal2")
    sesion = await verificador(red).verificar(par.firmar(claims))
    assert sesion.sub == sub
    assert sesion.aal == "aal2"
    assert sesion.claims["email"] == "ficticio@example.test"  # el payload completo viaja a la base (V-05)
    assert red.llamadas_jwks == 1
    assert red.llamadas_auth == 0


async def test_las_dos_claves_conviven_y_cada_token_usa_la_suya() -> None:
    ec, rsa = par_ec("ec-1"), par_rsa("rsa-1")
    v = verificador(RedFalsa(jwks=[ec.jwk, rsa.jwk]))
    await acepta(v, ec.firmar(claims_validos()))
    await acepta(v, rsa.firmar(claims_validos()))


async def test_la_firma_se_revisa_en_cada_peticion_no_solo_la_primera() -> None:
    par = par_ec()
    red = RedFalsa(jwks=[par.jwk])
    v = verificador(red)
    valido = par.firmar(claims_validos())
    await acepta(v, valido)
    otra = par_ec("ec-1")  # mismo kid, otra clave
    await rechaza(v, otra.firmar(claims_validos()))
    assert red.llamadas_jwks == 1


# --- ataques a la firma ---------------------------------------------------------------------------------------------


async def test_firma_de_otra_clave_con_el_kid_de_la_buena_se_rechaza() -> None:
    buena, intrusa = par_ec("k"), par_ec("k")
    await rechaza(verificador(RedFalsa(jwks=[buena.jwk])), intrusa.firmar(claims_validos()))


async def test_kid_que_no_existe_se_rechaza() -> None:
    par = par_ec("real")
    await rechaza(verificador(RedFalsa(jwks=[par.jwk])), par.firmar(claims_validos(), kid="inventado"))


async def test_algoritmo_del_token_distinto_al_de_la_clave_se_rechaza() -> None:
    """Token que dice RS256 pero su kid es de una clave EC (y al revés): no se prueba con la clave equivocada."""
    ec, rsa = par_ec("ec-1"), par_rsa("rsa-1")
    v = verificador(RedFalsa(jwks=[ec.jwk, rsa.jwk]))
    for token in (rsa.firmar(claims_validos(), kid="ec-1"), ec.firmar(claims_validos(), kid="rsa-1")):
        # El motivo exacto fija la comparación explícita del alg del token con el de la clave (sin ella, PyJWT lo
        # rechazaría igual pero como «firma_invalida»: la mutación M8 lo demuestra).
        with pytest.raises(TokenInvalido, match=r"^algoritmo_distinto_al_de_la_clave$"):
            await v.verificar(token)


async def test_confusion_de_algoritmo_hs256_con_la_clave_publica_como_secreto() -> None:
    """El ataque clásico: firmar con HS256 usando como secreto la clave PÚBLICA (que es pública) y el kid real."""
    par = par_ec("real")
    red = RedFalsa(jwks=[par.jwk])
    for secreto in (par.pem_publica, par.pem_publica.strip(), json.dumps(par.jwk).encode()):
        token = token_hs256(secreto, claims_validos(), {"kid": "real"})
        await rechaza(verificador(red), token)
        await rechaza(verificador(red, modo="jwks_con_respaldo"), token)  # tampoco con el respaldo encendido
    assert red.llamadas_auth == 0  # el proyecto SÍ tiene claves asimétricas: un HS256 no cuesta ninguna llamada a Auth


async def test_confusion_de_algoritmo_con_rsa_y_hs256() -> None:
    par = par_rsa("real")
    token = token_hs256(par.pem_publica, claims_validos(), {"kid": "real"})
    await rechaza(verificador(RedFalsa(jwks=[par.jwk])), token)


async def test_alg_none_con_el_kid_real_se_rechaza() -> None:
    par = par_ec("real")
    await rechaza(verificador(RedFalsa(jwks=[par.jwk])), token_manual({"alg": "none", "kid": "real"}, claims_validos()))


async def test_payload_manipulado_con_la_firma_original() -> None:
    par = par_ec()
    v = verificador(RedFalsa(jwks=[par.jwk]))
    token = par.firmar(claims_validos(sub=str(uuid.uuid4()), aal="aal1"))
    cabeza, _, firma = token.split(".")
    falso = token_manual({"alg": "ES256", "kid": par.kid, "typ": "JWT"}, claims_validos(aal="aal2")).split(".")[1]
    await rechaza(v, f"{cabeza}.{falso}.{firma}")
    # cambiar un solo carácter de la firma
    cambiado = firma[:-2] + ("AA" if not firma.endswith("AA") else "BB")
    await rechaza(v, f"{cabeza}.{token.split('.')[1]}.{cambiado}")


async def test_encabezado_manipulado_con_la_firma_original() -> None:
    par = par_ec()
    v = verificador(RedFalsa(jwks=[par.jwk]))
    token = par.firmar(claims_validos())
    _, cuerpo, firma = token.split(".")
    otra_cabeza = token_manual({"alg": "ES256", "kid": par.kid, "typ": "otro"}, {}).split(".")[0]
    await rechaza(v, f"{otra_cabeza}.{cuerpo}.{firma}")


@pytest.mark.parametrize("encabezado", ["jku", "jwk", "x5u", "x5c", "crit"])
async def test_el_token_no_puede_traer_su_propia_clave_ni_su_direccion(encabezado: str) -> None:
    par = par_ec()
    token = par.firmar(claims_validos())
    _, cuerpo, firma = token.split(".")
    mala = token_manual({"alg": "ES256", "kid": par.kid, encabezado: "https://atacante.example/jwks.json"}, {}).split(
        "."
    )[0]
    red = RedFalsa(jwks=[par.jwk])
    await rechaza(verificador(red), f"{mala}.{cuerpo}.{firma}")
    assert red.llamadas_jwks == 0  # ni siquiera se pidió el JWKS: se rechazó por el encabezado


# --- claims con firma buena -----------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "cambios",
    [
        {"iss": "https://otro.example/auth/v1"},
        {"aud": "anon"},
        {"role": "service_role"},
        {"role": "anon"},
        {"sub": ""},
        {"sub": "no-es-uuid"},
        {"sub": "00000000-0000-0000-0000-000000000000"},
        {"iat": None},
        {"nbf": int(time.time()) + 3600},
        {"iat": int(time.time()) + 3600},
    ],
)
async def test_claims_incorrectos_con_firma_valida_se_rechazan(cambios: dict[str, Any]) -> None:
    par = par_ec()
    await rechaza(verificador(RedFalsa(jwks=[par.jwk])), par.firmar(claims_validos(**cambios)))


async def test_token_vencido_con_firma_valida_dice_vencido() -> None:
    par = par_ec()
    v = verificador(RedFalsa(jwks=[par.jwk]))
    with pytest.raises(TokenVencido):
        await v.verificar(par.firmar(claims_validos(exp=int(time.time()) - 1)))
    await acepta(v, par.firmar(claims_validos(exp=int(time.time()) + 30)))


async def test_vencido_con_firma_falsa_no_revela_que_vencio() -> None:
    """Solo quien tiene una firma buena averigua que su token venció: un atacante recibe siempre lo mismo."""
    buena, intrusa = par_ec("k"), par_ec("k")
    await rechaza(verificador(RedFalsa(jwks=[buena.jwk])), intrusa.firmar(claims_validos(exp=int(time.time()) - 1000)))


async def test_vencimiento_sin_tolerancia_pero_nbf_si_la_tiene() -> None:
    par = par_ec()
    v = verificador(RedFalsa(jwks=[par.jwk]), tolerancia_s=30)
    ahora = int(time.time())
    with pytest.raises(TokenVencido):
        await v.verificar(par.firmar(claims_validos(exp=ahora - 5)))
    await acepta(v, par.firmar(claims_validos(nbf=ahora + 10)))
    await rechaza(v, par.firmar(claims_validos(nbf=ahora + 120)))


@pytest.mark.parametrize(("aal", "esperado"), [("aal1", "aal1"), ("aal2", "aal2"), (None, "aal1"), ("aal9", "aal1")])
async def test_aal_del_token_firmado(aal: str | None, esperado: str) -> None:
    par = par_ec()
    sesion = await verificador(RedFalsa(jwks=[par.jwk])).verificar(par.firmar(claims_validos(aal=aal)))
    assert sesion.aal == esperado


# --- el JWKS: renovación, rotación y caída ----------------------------------------------------------------------------


async def test_rotacion_la_clave_nueva_se_aprende_con_una_sola_renovacion() -> None:
    vieja, nueva = par_ec("vieja"), par_ec("nueva")
    red = RedFalsa(jwks=[vieja.jwk])
    reloj = Reloj()
    v = verificador(red, reloj)
    await acepta(v, vieja.firmar(claims_validos()))
    # Auth rota: publica las dos y firma con la nueva
    red.jwks = [vieja.jwk, nueva.jwk]
    await rechaza(v, nueva.firmar(claims_validos()))  # dentro de los 30 s no se renueva todavía
    assert red.llamadas_jwks == 1
    reloj.t += 31
    await acepta(v, nueva.firmar(claims_validos()))
    assert red.llamadas_jwks == 2
    await acepta(v, vieja.firmar(claims_validos()))  # ambas siguen válidas mientras Auth las publique


async def test_clave_revocada_desaparece_al_renovar() -> None:
    vieja, nueva = par_ec("vieja"), par_ec("nueva")
    red = RedFalsa(jwks=[vieja.jwk, nueva.jwk])
    reloj = Reloj()
    v = verificador(red, reloj)
    await acepta(v, vieja.firmar(claims_validos()))
    red.jwks = [nueva.jwk]  # revocada
    reloj.t += 700  # pasa el intervalo de renovación (600 s)
    await acepta(v, vieja.firmar(claims_validos()))  # esta petición lanza la renovación y usa lo que tiene
    await asyncio.sleep(0.05)  # la renovación en segundo plano termina
    assert red.llamadas_jwks == 2
    await rechaza(v, vieja.firmar(claims_validos()))
    await acepta(v, nueva.firmar(claims_validos()))


async def test_la_renovacion_en_segundo_plano_no_hace_esperar_a_nadie() -> None:
    par = par_ec()
    red = RedFalsa(jwks=[par.jwk])
    reloj = Reloj()
    v = verificador(red, reloj)
    await acepta(v, par.firmar(claims_validos()))
    red.pausa = asyncio.Event()  # la próxima descarga se queda esperando
    reloj.t += 700
    # la petición NO espera a la descarga atascada
    sesion = await asyncio.wait_for(v.verificar(par.firmar(claims_validos())), timeout=1)
    assert sesion.aal == "aal2"
    # y las siguientes tampoco lanzan otra descarga mientras la primera sigue en curso
    for _ in range(20):
        await v.verificar(par.firmar(claims_validos()))
    await asyncio.sleep(0.02)
    assert red.llamadas_jwks == 2
    red.pausa.set()
    await v.cerrar()


async def test_jwks_caido_con_claves_en_memoria_sigue_verificando_hasta_la_edad_maxima() -> None:
    par = par_ec()
    red = RedFalsa(jwks=[par.jwk])
    reloj = Reloj()
    v = verificador(red, reloj)
    await acepta(v, par.firmar(claims_validos()))
    red.jwks_caido = True
    reloj.t += 700
    await acepta(v, par.firmar(claims_validos()))  # lanza la renovación en segundo plano, que falla
    await asyncio.sleep(0.05)
    reloj.t += 2000  # 2700 s en total: aún dentro de los 3600 s
    await acepta(v, par.firmar(claims_validos()))
    reloj.t += 1000  # 3700 s: las claves ya son demasiado viejas
    await rechaza(v, par.firmar(claims_validos()), AutenticacionNoDisponible)


async def test_con_claves_vencidas_y_jwks_caido_el_respaldo_pregunta_a_auth() -> None:
    par = par_ec()
    red = RedFalsa(jwks=[par.jwk])
    reloj = Reloj()
    v = verificador(red, reloj, modo="jwks_con_respaldo")
    await acepta(v, par.firmar(claims_validos()))
    assert red.llamadas_auth == 0
    red.jwks_caido = True
    reloj.t += 4000
    token = par.firmar(claims_validos())
    sesion = await v.verificar(token)
    assert red.llamadas_auth == 1
    assert sesion.aal == "aal2"
    # un token con firma falsa NO pasa por el respaldo si Auth lo rechaza
    red.auth_estado = 401
    await rechaza(v, par_ec().firmar(claims_validos(), kid=par.kid))


async def test_un_kid_desconocido_nunca_va_al_respaldo() -> None:
    """Si no, un atacante obligaría al backend a llamar a Auth tantas veces como tokens falsos mande."""
    par = par_ec("real")
    red = RedFalsa(jwks=[par.jwk])
    v = verificador(red, modo="jwks_con_respaldo")
    for i in range(100):
        await rechaza(v, par.firmar(claims_validos(), kid=f"falso-{i}"))
    assert red.llamadas_auth == 0


async def test_claves_no_aceptables_del_jwks_se_ignoran() -> None:
    bueno = par_ec("bueno")
    p384 = par_ec("p384", "P-384")
    debil = par_rsa("debil", bits=1024)
    red = RedFalsa(jwks=[p384.jwk, debil.jwk, bueno.jwk])
    v = verificador(red)
    await acepta(v, bueno.firmar(claims_validos()))
    with pytest.warns(InsecureKeyLengthWarning):  # PyJWT avisa al firmar con una clave RSA de 1024 bits
        token_debil = debil.firmar(claims_validos())
    await rechaza(v, token_debil)
    p384_token = token_manual({"alg": "ES384", "kid": "p384"}, claims_validos(), b"x")
    await rechaza(v, p384_token)


async def test_jwks_con_kid_repetido_conserva_el_primero() -> None:
    primero, segundo = par_ec("repetido"), par_ec("repetido")
    v = verificador(RedFalsa(jwks=[primero.jwk, segundo.jwk]))
    await acepta(v, primero.firmar(claims_validos()))
    await rechaza(v, segundo.firmar(claims_validos()))


async def test_un_jwks_con_mas_de_20_claves_solo_usa_las_20_primeras() -> None:
    pares = [par_ec(f"k{i}") for i in range(25)]
    v = verificador(RedFalsa(jwks=[p.jwk for p in pares]))
    await acepta(v, pares[0].firmar(claims_validos()))
    await acepta(v, pares[19].firmar(claims_validos()))
    await rechaza(v, pares[24].firmar(claims_validos()))


async def test_algoritmos_configurados_se_respetan() -> None:
    ec, rsa = par_ec("e"), par_rsa("r")
    v = verificador(RedFalsa(jwks=[ec.jwk, rsa.jwk]), algoritmos=("ES256",))
    await acepta(v, ec.firmar(claims_validos()))
    await rechaza(v, rsa.firmar(claims_validos()))
