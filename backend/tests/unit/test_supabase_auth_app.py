"""B-23 dentro de la aplicación: el verificador real conectado a ``Politica`` (``core/permisos.py``) y al arranque.

Comprueba lo que ve el CLIENTE: códigos 401/403/503, mensajes que no ayudan a un atacante y que las negaciones
existentes (admin sin ``aal2`` sin rol, ``sub`` vacío, perfil inactivo) siguen igual con el verificador real. Tokens y
claves ficticios; nada toca Supabase. Las pruebas que firman con ES256 se omiten si falta ``cryptography``.
"""

from __future__ import annotations

import os
import sys
import time
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from control_entes.core import supabase_auth
from control_entes.core.sesion import Rol, VerificadorRechazaTodo
from control_entes.core.supabase_auth import VerificadorSupabase
from control_entes.main import app_desde_entorno, crear_app
from tests.ayudas import PerfilesSimulados, agregar_rutas_de_prueba, cabecera
from tests.ayudas_auth import (
    SECRETO_HS256_FICTICIO,
    URL_SUPABASE,
    ParDeClaves,
    RedFalsa,
    claims_validos,
    config_auth,
    par_ec,
    token_hs256,
    token_manual,
)
from tests.conftest import config_de_prueba

RUTA = "/prueba/cualquiera"
SOLO_ADMIN = "/prueba/solo-admin"
MENSAJE_GENERICO = "El token de acceso no es válido."


@pytest.fixture
def par() -> ParDeClaves:
    pytest.importorskip("cryptography", reason="falta cryptography (pyjwt[crypto]): ver DISENO_BACKEND.md §14.8")
    return par_ec()


def armar(red: RedFalsa, perfiles: PerfilesSimulados, **cambios: Any) -> Iterator[TestClient]:
    app = crear_app(config_de_prueba(), verificador=VerificadorSupabase(config_auth(**cambios), red), perfiles=perfiles)
    agregar_rutas_de_prueba(app)
    with TestClient(app) as cliente:
        yield cliente


@pytest.fixture
def perfiles() -> PerfilesSimulados:
    return PerfilesSimulados()


@pytest.fixture
def cliente(par: ParDeClaves, perfiles: PerfilesSimulados) -> Iterator[TestClient]:
    yield from armar(RedFalsa(jwks=[par.jwk]), perfiles)


# --- lo que ya funcionaba con el verificador simulado sigue funcionando con el real --------------------------------


def test_token_valido_y_rol_entra(cliente: TestClient, par: ParDeClaves, perfiles: PerfilesSimulados) -> None:
    sub = perfiles.agregar(Rol.ENLACE)
    r = cliente.get(RUTA, headers=cabecera(par.firmar(claims_validos(sub=sub, aal="aal1"))))
    assert r.status_code == 200


def test_admin_sin_aal2_no_tiene_rol_y_con_aal2_si(
    cliente: TestClient, par: ParDeClaves, perfiles: PerfilesSimulados
) -> None:
    sub = perfiles.agregar(Rol.ADMIN)
    r = cliente.get(SOLO_ADMIN, headers=cabecera(par.firmar(claims_validos(sub=sub, aal="aal1"))))
    assert r.status_code == 403
    assert "dos pasos" in r.json()["detail"]
    sin_aal = par.firmar(claims_validos(sub=sub, aal=None))
    assert cliente.get(SOLO_ADMIN, headers=cabecera(sin_aal)).status_code == 403
    assert cliente.get(SOLO_ADMIN, headers=cabecera(par.firmar(claims_validos(sub=sub, aal="aal2")))).status_code == 200


def test_cuenta_inactiva_o_sin_perfil_sigue_negada(
    cliente: TestClient, par: ParDeClaves, perfiles: PerfilesSimulados
) -> None:
    inactivo = perfiles.agregar(Rol.ENLACE, activo=False)
    r = cliente.get(RUTA, headers=cabecera(par.firmar(claims_validos(sub=inactivo))))
    assert (r.status_code, r.json()["codigo"]) == (403, "cuenta_inactiva")
    r = cliente.get(RUTA, headers=cabecera(par.firmar(claims_validos(sub=str(uuid.uuid4())))))
    assert r.status_code == 403


@pytest.mark.parametrize("sub", ["", None, "no-es-uuid", "00000000-0000-0000-0000-000000000000"])
def test_sub_vacio_o_invalido_no_cambia_de_rol_ni_entra(
    cliente: TestClient, par: ParDeClaves, perfiles: PerfilesSimulados, sub: str | None
) -> None:
    perfiles.agregar(Rol.ADMIN)
    r = cliente.get(SOLO_ADMIN, headers=cabecera(par.firmar(claims_validos(sub=sub, aal="aal2"))))
    assert r.status_code == 401
    assert r.json()["detail"] == MENSAJE_GENERICO


# --- el cliente no aprende nada de un token falso ----------------------------------------------------------------


def test_todo_token_falso_recibe_la_misma_respuesta(cliente: TestClient, par: ParDeClaves) -> None:
    """Firma falsa, kid inventado, alg none, HS256, claims raros, basura, vencido con firma falsa: mismo 401 y texto."""
    intrusa = par_ec(par.kid)
    falsos = [
        intrusa.firmar(claims_validos()),
        intrusa.firmar(claims_validos(exp=int(time.time()) - 1000)),
        par.firmar(claims_validos(), kid="inventado"),
        par.firmar(claims_validos(iss="https://otro.example/auth/v1")),
        par.firmar(claims_validos(role="service_role")),
        par.firmar(claims_validos(aud="otra")),
        token_manual({"alg": "none", "kid": par.kid}, claims_validos()),
        token_hs256(par.pem_publica, claims_validos(), {"kid": par.kid}),
        token_hs256(SECRETO_HS256_FICTICIO, claims_validos()),
        "basura",
        "a.b.c",
    ]
    respuestas = set()
    for token in falsos:
        r = cliente.get(RUTA, headers=cabecera(token))
        assert r.status_code == 401, token
        assert r.headers["www-authenticate"] == "Bearer"
        respuestas.add((r.json()["codigo"], r.json()["detail"], r.json()["title"]))
    assert respuestas == {("credenciales", MENSAJE_GENERICO, "No autenticado")}


def test_solo_con_firma_buena_se_sabe_que_vencio(cliente: TestClient, par: ParDeClaves) -> None:
    r = cliente.get(RUTA, headers=cabecera(par.firmar(claims_validos(exp=int(time.time()) - 5))))
    assert r.status_code == 401
    assert "venció" in r.json()["detail"]


def test_jwks_caido_en_frio_responde_503_y_no_401(perfiles: PerfilesSimulados) -> None:
    """Un fallo de Supabase no es culpa del usuario: 503 con Retry-After, para que la app no cierre su sesión."""
    red = RedFalsa(jwks_caido=True)
    token = token_manual({"alg": "ES256", "kid": "k"}, claims_validos(), b"x")
    for cliente in armar(red, perfiles):
        r = cliente.get(RUTA, headers=cabecera(token))
        assert r.status_code == 503
        assert r.json()["codigo"] == "red"
        assert r.json()["detail"] == "El servicio de autenticación no está disponible."
        assert r.headers["retry-after"] == "5"
        assert "www-authenticate" not in r.headers
        # la ruta pública sigue viva
        assert cliente.get("/prueba/publica").status_code == 200
        assert cliente.get("/salud").status_code == 200


def test_respuesta_503_no_muestra_detalles_internos(perfiles: PerfilesSimulados) -> None:
    red = RedFalsa(jwks_caido=True)
    token = token_manual({"alg": "ES256", "kid": "k"}, claims_validos(), b"x")
    for cliente in armar(red, perfiles):
        cuerpo = cliente.get(RUTA, headers=cabecera(token)).text
        for prohibido in ("caído", "jwks", "supabase", "kid", URL_SUPABASE):
            assert prohibido.lower() not in cuerpo.lower()


# --- arranque ------------------------------------------------------------------------------------------------------

BASE = {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test"}


def poner_entorno(monkeypatch: pytest.MonkeyPatch, **valores: str) -> None:
    for nombre in [n for n in os.environ if n.startswith("CE_")]:
        monkeypatch.delenv(nombre)
    for nombre, valor in {**BASE, **valores}.items():
        monkeypatch.setenv(nombre, valor)


def test_por_defecto_el_arranque_sigue_negando_todo(monkeypatch: pytest.MonkeyPatch) -> None:
    poner_entorno(monkeypatch)
    app = app_desde_entorno()
    assert isinstance(app.state.verificador, VerificadorRechazaTodo)
    poner_entorno(monkeypatch, CE_SUPABASE_URL=URL_SUPABASE)  # tener la dirección NO enciende nada por sí sola
    assert isinstance(app_desde_entorno().state.verificador, VerificadorRechazaTodo)


def test_modo_jwks_exige_la_direccion_de_supabase(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    poner_entorno(monkeypatch, CE_AUTH_MODO="jwks")
    with pytest.raises(SystemExit) as e:
        app_desde_entorno()
    assert e.value.code == 2
    assert "CE_SUPABASE_URL" in capsys.readouterr().err


def test_modo_jwks_arma_el_verificador_real(monkeypatch: pytest.MonkeyPatch) -> None:
    pytest.importorskip("cryptography", reason="falta cryptography (pyjwt[crypto]): ver DISENO_BACKEND.md §14.8")
    poner_entorno(monkeypatch, CE_AUTH_MODO="jwks", CE_SUPABASE_URL=URL_SUPABASE)
    app = app_desde_entorno()
    assert isinstance(app.state.verificador, VerificadorSupabase)
    with TestClient(app) as cliente:  # el ciclo de vida cierra el verificador sin errores
        assert cliente.get("/salud").status_code == 200


def test_sin_cryptography_el_modo_jwks_no_arranca_en_vez_de_quedar_abierto(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(supabase_auth, "has_crypto", False)
    poner_entorno(monkeypatch, CE_AUTH_MODO="jwks", CE_SUPABASE_URL=URL_SUPABASE)
    with pytest.raises(SystemExit) as e:
        app_desde_entorno()
    assert e.value.code == 2
    assert "cryptography" in capsys.readouterr().err


def test_sin_pyjwt_el_modo_jwks_no_arranca(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setitem(sys.modules, "control_entes.core.supabase_auth", None)  # «import» falla con ImportError
    poner_entorno(monkeypatch, CE_AUTH_MODO="jwks", CE_SUPABASE_URL=URL_SUPABASE)
    with pytest.raises(SystemExit) as e:
        app_desde_entorno()
    assert e.value.code == 2
    assert "pyjwt[crypto]" in capsys.readouterr().err


def test_con_el_modo_apagado_no_se_importa_pyjwt(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(sys.modules, "control_entes.core.supabase_auth", None)
    poner_entorno(monkeypatch)
    assert isinstance(app_desde_entorno().state.verificador, VerificadorRechazaTodo)
