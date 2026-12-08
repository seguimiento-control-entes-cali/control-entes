"""B-23: variables ``CE_AUTH_*`` (``core/auth_config.py``): valores por defecto seguros y rechazo de lo inválido."""

from __future__ import annotations

import re

import pytest

from control_entes.core import auth_config
from control_entes.core.auth_config import ConfigAuth
from control_entes.core.config import Config, ErrorConfiguracion
from tests.ayudas_auth import CLAVE_PUBLICABLE_FICTICIA, EMISOR, URL_JWKS, URL_SUPABASE, URL_USUARIO
from tests.conftest import RAIZ_BACKEND

BASE = {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test", "CE_SUPABASE_URL": URL_SUPABASE}


def leer(**extra: str) -> ConfigAuth:
    env = {**BASE, **extra}
    return ConfigAuth.desde_entorno(env, Config.desde_entorno(env))


def test_por_defecto_esta_apagado() -> None:
    assert leer().modo == "apagado"
    assert not leer().respaldo
    sin_url = {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test"}
    assert ConfigAuth.desde_entorno(sin_url, Config.desde_entorno(sin_url)).modo == "apagado"


def test_modo_jwks_toma_los_valores_del_diseno() -> None:
    c = leer(CE_AUTH_MODO="jwks")
    assert (c.modo, c.emisor, c.audiencia, c.jwks_url, c.usuario_url) == (
        "jwks",
        EMISOR,
        "authenticated",
        URL_JWKS,
        URL_USUARIO,
    )
    assert c.algoritmos == ("ES256", "RS256")
    assert (c.jwks_intervalo_s, c.jwks_max_edad_s, c.jwks_espera_min_s) == (600.0, 3600.0, 30.0)
    assert (c.tolerancia_s, c.respaldo_cache_s, c.timeout_s) == (30.0, 30.0, 3.0)
    assert not c.respaldo


def test_hs256_y_none_nunca_estan_en_la_lista() -> None:
    assert "HS256" not in auth_config.ALGORITMOS_PERMITIDOS
    for malo in ("HS256", "none", "ES256,HS256", "ES256,none", "RS512"):
        with pytest.raises(ErrorConfiguracion, match="CE_AUTH_ALGORITMOS"):
            leer(CE_AUTH_MODO="jwks", CE_AUTH_ALGORITMOS=malo)
    assert leer(CE_AUTH_MODO="jwks", CE_AUTH_ALGORITMOS="ES256").algoritmos == ("ES256",)
    assert leer(CE_AUTH_MODO="jwks", CE_AUTH_ALGORITMOS="ES256, ES256").algoritmos == ("ES256",)


def test_modo_invalido() -> None:
    with pytest.raises(ErrorConfiguracion, match="CE_AUTH_MODO"):
        leer(CE_AUTH_MODO="si")


def test_el_modo_jwks_exige_la_direccion_y_el_respaldo_la_clave_publicable() -> None:
    sin_url = {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test", "CE_AUTH_MODO": "jwks"}
    with pytest.raises(ErrorConfiguracion, match="CE_SUPABASE_URL"):
        ConfigAuth.desde_entorno(sin_url, Config.desde_entorno(sin_url))
    with pytest.raises(ErrorConfiguracion, match="CE_SUPABASE_CLAVE_PUBLICABLE"):
        leer(CE_AUTH_MODO="jwks_con_respaldo")
    c = leer(CE_AUTH_MODO="jwks_con_respaldo", CE_SUPABASE_CLAVE_PUBLICABLE=CLAVE_PUBLICABLE_FICTICIA)
    assert c.respaldo
    assert c.clave_publicable == CLAVE_PUBLICABLE_FICTICIA


@pytest.mark.parametrize(
    ("nombre", "valor"),
    [
        ("CE_AUTH_JWKS_INTERVALO_S", "59"),
        ("CE_AUTH_JWKS_INTERVALO_S", "3601"),
        ("CE_AUTH_JWKS_INTERVALO_S", "abc"),
        ("CE_AUTH_JWKS_INTERVALO_S", "nan"),
        ("CE_AUTH_JWKS_INTERVALO_S", "inf"),
        ("CE_AUTH_JWKS_MAX_EDAD_S", "599"),  # menor que el intervalo
        ("CE_AUTH_JWKS_MAX_EDAD_S", "86401"),
        ("CE_AUTH_JWKS_ESPERA_MIN_S", "4"),
        ("CE_AUTH_JWKS_ESPERA_MIN_S", "601"),
        ("CE_AUTH_TOLERANCIA_S", "-1"),
        ("CE_AUTH_TOLERANCIA_S", "121"),
        ("CE_AUTH_RESPALDO_CACHE_S", "0"),
        ("CE_AUTH_RESPALDO_CACHE_S", "61"),
    ],
)
def test_numeros_fuera_de_rango_impiden_arrancar(nombre: str, valor: str) -> None:
    with pytest.raises(ErrorConfiguracion, match=nombre):
        leer(CE_AUTH_MODO="jwks", **{nombre: valor})


def test_los_mensajes_nombran_la_variable_y_no_su_valor() -> None:
    with pytest.raises(ErrorConfiguracion) as e:
        leer(CE_AUTH_MODO="jwks", CE_AUTH_JWKS_INTERVALO_S="valor-secreto-xyz", CE_AUTH_ALGORITMOS="otro-valor-xyz")
    assert "xyz" not in str(e.value)


def test_numeros_dentro_de_rango() -> None:
    c = leer(
        CE_AUTH_MODO="jwks",
        CE_AUTH_JWKS_INTERVALO_S="60",
        CE_AUTH_JWKS_MAX_EDAD_S="86400",
        CE_AUTH_JWKS_ESPERA_MIN_S="5",
        CE_AUTH_TOLERANCIA_S="0",
        CE_AUTH_RESPALDO_CACHE_S="1",
    )
    assert (c.jwks_intervalo_s, c.jwks_max_edad_s, c.jwks_espera_min_s, c.tolerancia_s, c.respaldo_cache_s) == (
        60.0,
        86400.0,
        5.0,
        0.0,
        1.0,
    )


@pytest.mark.parametrize(
    ("url", "entorno", "valido"),
    [
        ("https://otro.example/jwks", "produccion", True),
        ("http://otro.example/jwks", "prueba", False),
        ("http://127.0.0.1:9999/jwks", "prueba", True),
        ("http://localhost:9999/jwks", "desarrollo", True),
        ("http://127.0.0.1:9999/jwks", "produccion", False),
        ("ftp://x/jwks", "prueba", False),
        ("file:///etc/passwd", "prueba", False),
        ("https://x y/jwks", "prueba", False),
    ],
)
def test_direccion_del_jwks(url: str, entorno: str, valido: bool) -> None:
    env = {**BASE, "CE_ENTORNO": entorno, "CE_AUTH_MODO": "jwks", "CE_AUTH_JWKS_URL": url}
    if entorno == "produccion":
        env["CE_ORIGENES_PERMITIDOS"] = "https://app.ejemplo.test"
    if valido:
        assert ConfigAuth.desde_entorno(env, Config.desde_entorno(env)).jwks_url == url
    else:
        with pytest.raises(ErrorConfiguracion, match="CE_AUTH_JWKS_URL"):
            ConfigAuth.desde_entorno(env, Config.desde_entorno(env))


def test_se_juntan_todos_los_problemas() -> None:
    with pytest.raises(ErrorConfiguracion) as e:
        leer(CE_AUTH_MODO="jwks", CE_AUTH_TOLERANCIA_S="999", CE_AUTH_ALGORITMOS="HS256", CE_AUTH_RESPALDO_CACHE_S="x")
    assert len(e.value.problemas) == 3


def test_una_clave_de_servicio_en_cualquier_variable_auth_sigue_rechazandose() -> None:
    """La protección de ``Config`` (clave secreta en cualquier CE_*) cubre también las variables nuevas."""
    env = {**BASE, "CE_AUTH_MODO": "jwks", "CE_AUTH_AUDIENCIA": "service_role"}
    with pytest.raises(ErrorConfiguracion, match="CE_AUTH_AUDIENCIA"):
        Config.desde_entorno(env)


def test_env_example_menciona_todas_las_variables_de_auth() -> None:
    texto = (RAIZ_BACKEND / ".env.example").read_text(encoding="utf-8")
    nombres = {v for n, v in vars(auth_config).items() if n.startswith("VAR_") and isinstance(v, str)}
    assert len(nombres) == 10
    for nombre in nombres:
        assert re.search(rf"^#?\s*{nombre}=", texto, re.MULTILINE), f"{nombre} no está en .env.example"
    activas = [ln for ln in texto.splitlines() if ln.startswith("CE_AUTH_")]
    assert activas == []  # el ejemplo no enciende nada por sí solo
