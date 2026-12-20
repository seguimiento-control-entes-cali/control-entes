"""B-03: configuración por variables de entorno validada al arrancar; rechaza claves secretas."""

from __future__ import annotations

import base64
import json
import re

import pytest

from control_entes.core import config as modulo_config
from control_entes.core import contexto_bd
from control_entes.core.config import Config, ErrorConfiguracion
from control_entes.main import app_desde_entorno, crear_app
from tests.conftest import RAIZ_BACKEND

BASE = {"CE_ENTORNO": "desarrollo", "CE_ORIGENES_PERMITIDOS": "http://localhost:5173"}
PROYECTO = "abcdefghij0123456789"  # 20 caracteres, como exige el patrón de la dirección de Supabase


def _jwt_con_rol(rol: str) -> str:
    """JWT ficticio (sin firma real) con ``role`` dado, solo para probar el rechazo por contenido."""

    def parte(d: dict[str, str]) -> str:
        return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")

    return f"{parte({'alg': 'HS256', 'typ': 'JWT'})}.{parte({'role': rol})}.firmaficticia"


def test_configuracion_minima_valida() -> None:
    cfg = Config.desde_entorno(BASE)
    assert cfg.entorno == "desarrollo"
    assert cfg.origenes_permitidos == ("http://localhost:5173",)
    assert cfg.nivel_registro == "INFO"
    assert cfg.documentacion_visible is True


def test_configuracion_completa_valida() -> None:
    cfg = Config.desde_entorno(
        {
            "CE_ENTORNO": "produccion",
            "CE_ORIGENES_PERMITIDOS": "https://seguimiento-control-entes-cali.github.io/, https://otro.ejemplo.test",
            "CE_SUPABASE_URL": f"https://{PROYECTO}.supabase.co/",
            "CE_SUPABASE_CLAVE_PUBLICABLE": "sb_publishable_ABCDEFGHIJ_1234",
            "CE_NIVEL_REGISTRO": "warning",
        }
    )
    assert cfg.entorno == "produccion"
    assert cfg.documentacion_visible is False
    assert cfg.origenes_permitidos == (
        "https://seguimiento-control-entes-cali.github.io",
        "https://otro.ejemplo.test",
    )
    assert cfg.supabase_url == f"https://{PROYECTO}.supabase.co"
    assert cfg.nivel_registro == "WARNING"


def test_falta_variable_da_error_claro_con_el_nombre() -> None:
    with pytest.raises(ErrorConfiguracion) as e:
        Config.desde_entorno({})
    texto = str(e.value)
    assert "CE_ENTORNO" in texto
    assert "CE_ORIGENES_PERMITIDOS" in texto
    assert len(e.value.problemas) == 2  # junta todos los problemas, no solo el primero


def test_entorno_desconocido() -> None:
    with pytest.raises(ErrorConfiguracion, match="CE_ENTORNO debe ser uno de"):
        Config.desde_entorno({**BASE, "CE_ENTORNO": "staging"})


@pytest.mark.parametrize(
    "valor",
    [
        "sb_secret_abcdefghijklmnop",
        "SERVICE_ROLE-algo",
        _jwt_con_rol("service_role"),
    ],
    ids=["sb_secret", "texto_service_role", "jwt_con_rol_service_role"],
)
def test_clave_secreta_se_rechaza_y_no_se_imprime(valor: str) -> None:
    with pytest.raises(ErrorConfiguracion) as e:
        Config.desde_entorno({**BASE, "CE_SUPABASE_CLAVE_PUBLICABLE": valor})
    texto = str(e.value)
    assert "CE_SUPABASE_CLAVE_PUBLICABLE" in texto
    assert "clave secreta" in texto
    assert valor not in texto  # el valor nunca aparece en el mensaje


def test_clave_secreta_se_rechaza_en_cualquier_variable_ce() -> None:
    with pytest.raises(ErrorConfiguracion, match="CE_OTRA"):
        Config.desde_entorno({**BASE, "CE_OTRA": "sb_secret_abcdefghijklmnop"})


def test_variables_ajenas_no_se_revisan() -> None:
    cfg = Config.desde_entorno({**BASE, "OTRA_COSA": "sb_secret_loquesea"})  # no empieza con CE_
    assert cfg.entorno == "desarrollo"


def test_jwt_anon_se_acepta_como_clave_publica() -> None:
    cfg = Config.desde_entorno({**BASE, "CE_SUPABASE_CLAVE_PUBLICABLE": _jwt_con_rol("anon")})
    assert cfg.clave_publicable


def test_clave_publicable_con_formato_incorrecto() -> None:
    with pytest.raises(ErrorConfiguracion, match="CE_SUPABASE_CLAVE_PUBLICABLE debe ser"):
        Config.desde_entorno({**BASE, "CE_SUPABASE_CLAVE_PUBLICABLE": "cualquier-cosa"})


def test_url_de_supabase_con_formato_incorrecto() -> None:
    with pytest.raises(ErrorConfiguracion, match="CE_SUPABASE_URL debe ser"):
        Config.desde_entorno({**BASE, "CE_SUPABASE_URL": "http://abcdefghij0123456789.supabase.co"})


def test_supabase_local_solo_fuera_de_produccion() -> None:
    """Robot E2E sobre una Supabase local (docs/backend/E2E_SUPABASE_LOCAL.md)."""
    local = {**BASE, "CE_SUPABASE_URL": "http://127.0.0.1:54321/"}
    assert Config.desde_entorno({**local, "CE_ENTORNO": "prueba"}).supabase_url == "http://127.0.0.1:54321"
    produccion = {"CE_ENTORNO": "produccion", "CE_ORIGENES_PERMITIDOS": "https://otro.ejemplo.test"}
    with pytest.raises(ErrorConfiguracion, match="CE_SUPABASE_URL debe ser"):
        Config.desde_entorno({**local, **produccion})


@pytest.mark.parametrize("entorno", ["desarrollo", "prueba", "produccion"])
@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:54321.ajeno.test",
        "http://127.0.0.1:54321" + "@ajeno.test",
        "http://usuario" + "@127.0.0.1:54321",
        "http://localhost.ajeno.test:54321",
        "http://192.168.1.5:54321",
        "http://[::1]:54321",
        "http://127.1:54321",
        "HTTP://LOCALHOST:54321",
        "http://127.0.0.1",
        "http://127.0.0.1:543210",
        "http://127.0.0.1:54321/otra",
        "http://127.0.0.1:54321\nhttp://ajeno.test",
        "http://127.0.0.1:\u0665\u0664\u0663\u0662\u0661",
        "https://127.0.0.1:54321",
    ],
)
def test_supabase_local_no_admite_otro_servidor(url: str, entorno: str) -> None:
    env = {**BASE, "CE_ENTORNO": entorno, "CE_ORIGENES_PERMITIDOS": "https://otro.ejemplo.test", "CE_SUPABASE_URL": url}
    with pytest.raises(ErrorConfiguracion, match="CE_SUPABASE_URL debe ser"):
        Config.desde_entorno(env)


@pytest.mark.parametrize("origenes", ["*", "https://*.ejemplo.test", "https://a.test,*"])
def test_origenes_sin_comodines(origenes: str) -> None:
    with pytest.raises(ErrorConfiguracion, match="comodines"):
        Config.desde_entorno({**BASE, "CE_ORIGENES_PERMITIDOS": origenes})


def test_http_local_solo_fuera_de_produccion() -> None:
    Config.desde_entorno({**BASE, "CE_ENTORNO": "prueba"})
    with pytest.raises(ErrorConfiguracion, match="no válida"):
        Config.desde_entorno({**BASE, "CE_ENTORNO": "produccion"})


def test_origen_http_no_local_se_rechaza() -> None:
    with pytest.raises(ErrorConfiguracion, match="no válida"):
        Config.desde_entorno({**BASE, "CE_ORIGENES_PERMITIDOS": "http://app.ejemplo.test"})


def test_nivel_de_registro_invalido() -> None:
    with pytest.raises(ErrorConfiguracion, match="CE_NIVEL_REGISTRO"):
        Config.desde_entorno({**BASE, "CE_NIVEL_REGISTRO": "charla"})


def test_arranque_con_configuracion_invalida_sale_con_codigo_2(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    for nombre in ("CE_ENTORNO", "CE_ORIGENES_PERMITIDOS"):
        monkeypatch.delenv(nombre, raising=False)
    with pytest.raises(SystemExit) as e:
        app_desde_entorno()
    assert e.value.code == 2
    err = capsys.readouterr().err
    assert "CE_ENTORNO" in err
    assert "Traceback" not in err


def test_arranque_con_configuracion_valida(monkeypatch: pytest.MonkeyPatch) -> None:
    for nombre, valor in BASE.items():
        monkeypatch.setenv(nombre, valor)
    assert app_desde_entorno().title


def _leer_env_example() -> dict[str, str]:
    valores: dict[str, str] = {}
    for linea in (RAIZ_BACKEND / ".env.example").read_text(encoding="utf-8").splitlines():
        if linea.strip() and not linea.lstrip().startswith("#"):
            nombre, _, valor = linea.partition("=")
            valores[nombre.strip()] = valor.strip()
    return valores


def test_env_example_menciona_todas_las_variables_y_funciona() -> None:
    texto = (RAIZ_BACKEND / ".env.example").read_text(encoding="utf-8")
    nombres = {
        valor for nombre, valor in vars(modulo_config).items() if nombre.startswith("VAR_") and isinstance(valor, str)
    }
    assert nombres  # la prueba no es vacía
    for nombre in nombres:
        assert re.search(rf"^#?\s*{nombre}=", texto, re.MULTILINE), f"{nombre} no está en .env.example"
    # Las variables activas del ejemplo producen una configuración válida (sin valores secretos).
    Config.desde_entorno(_leer_env_example())


def test_env_example_no_trae_secretos() -> None:
    texto = (RAIZ_BACKEND / ".env.example").read_text(encoding="utf-8")
    assert "sb_secret_" not in texto
    assert not re.search(r"eyJ[\w-]+\.[\w-]+\.[\w-]+", texto)  # ningún JWT
    for linea in texto.splitlines():
        if linea.strip().startswith("#"):
            continue
        _, _, valor = linea.partition("=")
        assert "service_role" not in valor.lower()


# --- B-22b ronda 2 (E): verificar la identidad tras cada sentencia, solo pruebas y desarrollo -------------------------
def test_verificar_identidad_por_sentencia_esta_apagada_por_defecto() -> None:
    assert Config.desde_entorno(BASE).bd_verificar_identidad_por_sentencia is False
    assert (
        Config.desde_entorno(
            {**BASE, "CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA": "0"}
        ).bd_verificar_identidad_por_sentencia
        is False
    )


@pytest.mark.parametrize("entorno", ["desarrollo", "prueba"])
def test_verificar_identidad_por_sentencia_se_puede_encender_fuera_de_produccion(entorno: str) -> None:
    cfg = Config.desde_entorno({**BASE, "CE_ENTORNO": entorno, "CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA": "1"})
    assert cfg.bd_verificar_identidad_por_sentencia is True


@pytest.mark.parametrize("valor", ["1", "true", "TRUE", "si"])
def test_verificar_identidad_por_sentencia_en_produccion_no_arranca(valor: str) -> None:
    entorno = {
        "CE_ENTORNO": "produccion",
        "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test",
        "CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA": valor,
    }
    with pytest.raises(ErrorConfiguracion, match="no se permite en producción"):
        Config.desde_entorno(entorno)


def test_verificar_identidad_por_sentencia_con_un_valor_raro_se_rechaza() -> None:
    with pytest.raises(ErrorConfiguracion, match="CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA debe ser"):
        Config.desde_entorno({**BASE, "CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA": "quizás"})


# --- Bloqueante 1 de la ronda 3: la variable DEBE llegar a la puerta única (antes se leía y nadie la usaba) -----------
VARIABLE_VERIFICAR = "CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA"


def test_la_puerta_unica_arranca_con_la_verificacion_por_sentencia_apagada() -> None:
    assert contexto_bd._VERIFICAR_POR_SENTENCIA_POR_DEFECTO is False


@pytest.mark.parametrize("valor", [True, False])
def test_crear_app_pasa_la_configuracion_a_la_puerta_unica(valor: bool) -> None:
    config = Config(
        entorno="prueba", origenes_permitidos=("https://app.ejemplo.test",), bd_verificar_identidad_por_sentencia=valor
    )
    crear_app(config)
    assert contexto_bd._VERIFICAR_POR_SENTENCIA_POR_DEFECTO is valor


def test_la_variable_de_entorno_llega_a_la_puerta_unica_por_el_arranque_real(monkeypatch: pytest.MonkeyPatch) -> None:
    """Camino completo: variable de entorno, ``app_desde_entorno``, ``Config``, ``crear_app`` y ``contexto_bd``."""
    for nombre, valor in {**BASE, "CE_ENTORNO": "prueba", VARIABLE_VERIFICAR: "1"}.items():
        monkeypatch.setenv(nombre, valor)
    app_desde_entorno()
    assert contexto_bd._VERIFICAR_POR_SENTENCIA_POR_DEFECTO is True
    monkeypatch.setenv(VARIABLE_VERIFICAR, "0")
    app_desde_entorno()
    assert contexto_bd._VERIFICAR_POR_SENTENCIA_POR_DEFECTO is False


def test_crear_app_se_niega_a_encender_la_verificacion_en_produccion() -> None:
    """Una ``Config`` armada a mano no pasa por ``desde_entorno``: ``crear_app`` repite la regla."""
    config = Config(
        entorno="produccion",
        origenes_permitidos=("https://app.ejemplo.test",),
        bd_verificar_identidad_por_sentencia=True,
    )
    with pytest.raises(RuntimeError, match="no se permite en producción"):
        crear_app(config)
    assert contexto_bd._VERIFICAR_POR_SENTENCIA_POR_DEFECTO is False


# --- AD-38 (DISENO_BACKEND §24): tamaño del grupo de conexiones por variable ---------------------------------------
def test_tamano_del_pool_por_defecto_igual_al_de_antes() -> None:
    config = Config.desde_entorno(BASE)
    assert (config.bd_pool_min, config.bd_pool_max) == (1, 10)


def test_tamano_del_pool_se_lee_de_las_variables() -> None:
    config = Config.desde_entorno({**BASE, "CE_BD_POOL_MIN": "2", "CE_BD_POOL_MAX": " 25 "})
    assert (config.bd_pool_min, config.bd_pool_max) == (2, 25)


@pytest.mark.parametrize(
    ("variables", "mensaje"),
    [
        ({"CE_BD_POOL_MIN": "-1"}, "CE_BD_POOL_MIN debe ser un número entero entre 0 y 50"),
        ({"CE_BD_POOL_MIN": "51"}, "CE_BD_POOL_MIN debe ser un número entero entre 0 y 50"),
        ({"CE_BD_POOL_MAX": "0"}, "CE_BD_POOL_MAX debe ser un número entero entre 1 y 100"),
        ({"CE_BD_POOL_MAX": "101"}, "CE_BD_POOL_MAX debe ser un número entero entre 1 y 100"),
        ({"CE_BD_POOL_MAX": "diez"}, "CE_BD_POOL_MAX debe ser un número entero entre 1 y 100"),
        ({"CE_BD_POOL_MAX": "1.5"}, "CE_BD_POOL_MAX debe ser un número entero entre 1 y 100"),
        ({"CE_BD_POOL_MAX": "²"}, "CE_BD_POOL_MAX debe ser un número entero entre 1 y 100"),
        ({"CE_BD_POOL_MIN": "5", "CE_BD_POOL_MAX": "4"}, "CE_BD_POOL_MIN no puede ser mayor que CE_BD_POOL_MAX"),
        ({"CE_BD_POOL_MIN": "11"}, "CE_BD_POOL_MIN no puede ser mayor que CE_BD_POOL_MAX"),
    ],
)
def test_tamano_del_pool_fuera_de_rango_se_rechaza_con_mensaje_claro(variables: dict[str, str], mensaje: str) -> None:
    with pytest.raises(ErrorConfiguracion) as error:
        Config.desde_entorno({**BASE, **variables})
    assert mensaje in error.value.problemas


def test_el_arranque_abre_el_pool_con_el_tamano_configurado(monkeypatch: pytest.MonkeyPatch) -> None:
    """``main._ciclo_de_vida`` pasa CE_BD_POOL_MIN/MAX a ``crear_pool`` (antes, 1 y 10 fijos en el código)."""
    from fastapi.testclient import TestClient

    import control_entes.main as principal

    pedidos: list[tuple[str, int, int]] = []

    class _PoolFalso:
        async def close(self) -> None:
            return None

    async def crear_pool_falso(dsn: str, *, min_size: int, max_size: int) -> _PoolFalso:
        pedidos.append((dsn, min_size, max_size))
        return _PoolFalso()

    monkeypatch.setattr(principal, "crear_pool", crear_pool_falso)
    url = "postgresql://ce_app:clave-ficticia@base.invalida.test:5432/postgres"
    config = Config.desde_entorno({**BASE, "CE_BD_URL": url, "CE_BD_POOL_MIN": "3", "CE_BD_POOL_MAX": "7"})
    with TestClient(crear_app(config)):
        pass
    assert pedidos == [(url, 3, 7)]


@pytest.mark.parametrize(
    ("minimo", "maximo"),
    [("0", "1"), ("0", "100"), ("50", "50"), ("50", "100"), ("1", "1"), ("010", "020")],
)
def test_tamano_del_pool_acepta_los_extremos_del_rango(minimo: str, maximo: str) -> None:
    """Validador del PR #140: los rangos son INCLUSIVOS (0..50 y 1..100), como dicen .env.example e
    INSTALACION_SERVIDOR.md; un ``<`` en lugar de ``<=`` en ``_entero_en_rango`` sobrevivía a las pruebas."""
    config = Config.desde_entorno({**BASE, "CE_BD_POOL_MIN": minimo, "CE_BD_POOL_MAX": maximo})
    assert (config.bd_pool_min, config.bd_pool_max) == (int(minimo), int(maximo))


def test_el_mensaje_del_pool_nunca_trae_el_valor_recibido() -> None:
    with pytest.raises(ErrorConfiguracion) as error:
        Config.desde_entorno({**BASE, "CE_BD_POOL_MIN": "777", "CE_BD_POOL_MAX": "clave-777"})
    assert len(error.value.problemas) == 2
    assert not any("777" in p for p in error.value.problemas)
    assert "777" not in str(error.value)
