"""B-50 (P-22, DISENO_BACKEND §25): ``GET /api/v1/interruptor`` y ``CE_GRUPOS_API``.

La 3.0 lee esta ruta en tiempo de ejecución para saber qué grupos van por el backend. Por defecto TODO APAGADO; solo la
configuración del servidor lo enciende; la ruta es pública, no lleva datos y no se guarda en caché.
"""

from __future__ import annotations

import dataclasses

import pytest
from fastapi.testclient import TestClient

from control_entes.core.config import VAR_GRUPOS_API, Config, ErrorConfiguracion
from control_entes.main import crear_app
from tests.ayudas import VerificadorSimulado
from tests.conftest import config_de_prueba

_BASE = {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test"}


def _cliente(config: Config) -> TestClient:
    return TestClient(crear_app(config, verificador=VerificadorSimulado()))


def test_por_defecto_todo_apagado_sin_sesion_y_sin_cache() -> None:
    with _cliente(config_de_prueba()) as cliente:
        r = cliente.get("/api/v1/interruptor")  # sin Authorization
    assert r.status_code == 200
    assert r.json() == {"grupos": {}}
    assert r.headers["cache-control"] == "no-store"


def test_la_configuracion_del_servidor_enciende_grupos_con_su_modo() -> None:
    config = Config.desde_entorno({**_BASE, VAR_GRUPOS_API: " lectura:solo_lectura , planes:completo "})
    assert config.grupos_api == (("lectura", "solo_lectura"), ("planes", "completo"))
    with _cliente(config) as cliente:
        r = cliente.get("/api/v1/interruptor")
    assert r.json() == {"grupos": {"lectura": "solo_lectura", "planes": "completo"}}


def test_el_cors_deja_leerla_desde_la_app() -> None:
    with _cliente(config_de_prueba()) as cliente:
        r = cliente.get("/api/v1/interruptor", headers={"Origin": "https://app.ejemplo.test"})
    assert r.headers["access-control-allow-origin"] == "https://app.ejemplo.test"


@pytest.mark.parametrize(
    "valor",
    [
        "lectura",  # sin modo: encender exige decir cuál (P-24)
        "lectura:si",
        "otro:completo",
        "identidad:completo",  # sin grupo (P-24)
        "auth:completo",  # al final (P-02)
        "lectura:completo,lectura:solo_lectura",
        "valor-inventado-xyz:completo",
    ],
)
def test_un_valor_mal_escrito_no_arranca_y_no_repite_el_valor(valor: str) -> None:
    with pytest.raises(ErrorConfiguracion) as error:
        Config.desde_entorno({**_BASE, VAR_GRUPOS_API: valor})
    assert all(VAR_GRUPOS_API in p for p in error.value.problemas)
    assert all("xyz" not in p for p in error.value.problemas)  # nombra la variable, nunca el valor


def test_vacia_es_todo_apagado() -> None:
    assert Config.desde_entorno({**_BASE, VAR_GRUPOS_API: " , "}).grupos_api == ()
    assert Config.desde_entorno(_BASE).grupos_api == ()


def test_solo_acepta_get() -> None:
    config = dataclasses.replace(config_de_prueba(), grupos_api=(("lectura", "completo"),))
    with _cliente(config) as cliente:
        assert cliente.post("/api/v1/interruptor").status_code == 405
        assert cliente.put("/api/v1/interruptor", json={"grupos": {}}).status_code == 405
        assert cliente.get("/api/v1/interruptor").json() == {"grupos": {"lectura": "completo"}}


# --- Grupo 4 (docs/backend/LISTO_GRUPO_SISTEMA_CUENTAS.md §2.1) ----------------------------------------------------

_PRODUCCION = {
    "CE_ENTORNO": "produccion",
    "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test",
    "CE_SUPABASE_URL": "https://abcdefghijklmnopqrst.supabase.co",
    "CE_SUPABASE_CLAVE_PUBLICABLE": "sb_publishable_" + "a" * 30,
}
_TODOS = "lectura:completo,requerimientos:completo,planes:completo,sistema_cuentas:completo"


@pytest.mark.parametrize("modo", ["completo", "solo_lectura"])
@pytest.mark.parametrize(
    ("faltan", "variables"),
    [
        ({"CE_FUNCIONES_MODO", "CE_ALMACEN_MODO"}, {}),
        ({"CE_FUNCIONES_MODO"}, {"CE_ALMACEN_MODO": "supabase"}),
        ({"CE_ALMACEN_MODO"}, {"CE_FUNCIONES_MODO": "supabase"}),
        ({"CE_FUNCIONES_MODO"}, {"CE_ALMACEN_MODO": "supabase", "CE_FUNCIONES_MODO": "apagado"}),
    ],
)
def test_en_produccion_sistema_cuentas_exige_funciones_y_almacen(
    modo: str, faltan: set[str], variables: dict[str, str]
) -> None:
    with pytest.raises(ErrorConfiguracion) as error:
        Config.desde_entorno({**_PRODUCCION, **variables, VAR_GRUPOS_API: f"lectura:completo,sistema_cuentas:{modo}"})
    nombrados = {v for v in ("CE_FUNCIONES_MODO", "CE_ALMACEN_MODO") for p in error.value.problemas if v in p}
    assert nombrados == faltan
    assert all("sistema_cuentas" in p for p in error.value.problemas)


def test_en_produccion_sistema_cuentas_arranca_con_funciones_y_almacen() -> None:
    config = Config.desde_entorno(
        {**_PRODUCCION, "CE_FUNCIONES_MODO": "supabase", "CE_ALMACEN_MODO": "supabase", VAR_GRUPOS_API: _TODOS}
    )
    assert ("sistema_cuentas", "completo") in config.grupos_api


def test_sin_sistema_cuentas_o_fuera_de_produccion_no_se_exige() -> None:
    # Los grupos 1 a 3 en producción no cambian (hoy el servidor real corre así)
    tres = "lectura:completo,requerimientos:completo,planes:completo"
    assert len(Config.desde_entorno({**_PRODUCCION, VAR_GRUPOS_API: tres}).grupos_api) == 3
    # Pruebas y ensayos encienden los cuatro grupos sin funciones reales (tests/contrato/test_monitor_procesos.py)
    assert len(Config.desde_entorno({**_BASE, VAR_GRUPOS_API: _TODOS}).grupos_api) == 4


# --- Validador del PR #296: arranque completo (servidor.validar) con las variables del servidor real ------------------
# Tabla de variables del paso 5 de docs/backend/GUIA_CONEXION_PASO_A_PASO.md (14 variables) + CE_BD_URL con la forma del
# paso 5.2 (usuario ce_app del pooler, sslmode=require; la clave es ficticia). Grupos de hoy: CLAUDE.md, 30-dic-2026.

_REAL = {
    "CE_ENTORNO": "produccion",
    "CE_ORIGENES_PERMITIDOS": "https://seguimiento-control-entes-cali.github.io",
    "CE_SUPABASE_URL": "https://xnerfqmjgunqddpwpoep.supabase.co",
    "CE_SUPABASE_CLAVE_PUBLICABLE": "sb_publishable_" + "b" * 30,
    "CE_AUTH_MODO": "jwks",
    "CE_ALMACEN_MODO": "supabase",
    "CE_FUNCIONES_MODO": "supabase",
    "CE_PROCESOS": "1",
    "CE_BD_POOL_MIN": "1",
    "CE_BD_POOL_MAX": "10",
    "CE_PROXIES_CONFIABLES": "0",
    "CE_NIVEL_REGISTRO": "INFO",
    "PORT": "8000",
    "CE_MONITOR_MODO": "apagado",
    "CE_BD_URL": (
        "postgresql://ce_app.xnerfqmjgunqddpwpoep:clave-ficticia@aws-0-us-east-1.pooler.supabase.com:6543/postgres"
        "?sslmode=require"
    ),
}
_HOY = "lectura:completo,requerimientos:completo,planes:completo"


def _arranca(env: dict[str, str]) -> bool:
    from control_entes.servidor import validar

    try:
        validar(env)
    except ErrorConfiguracion:
        return False
    return True


@pytest.mark.parametrize(
    "sin", [(), ("CE_FUNCIONES_MODO",), ("CE_ALMACEN_MODO",), ("CE_FUNCIONES_MODO", "CE_ALMACEN_MODO")]
)
def test_validador_el_servidor_real_de_hoy_arranca_con_o_sin_funciones_y_almacen(sin: tuple[str, ...]) -> None:
    env = {k: v for k, v in _REAL.items() if k not in sin}
    assert _arranca({**env, VAR_GRUPOS_API: _HOY})
    assert _arranca({**env, VAR_GRUPOS_API: ""})
    assert _arranca({**env, VAR_GRUPOS_API: "lectura:solo_lectura"})


def test_validador_el_valor_del_paso_3_arranca_en_el_servidor_real() -> None:
    assert _arranca({**_REAL, VAR_GRUPOS_API: _HOY + ",sistema_cuentas:completo"})


@pytest.mark.parametrize(
    "grupos",
    [
        _HOY + ",sistema_cuentas:completo",
        _HOY + ",sistema_cuentas:solo_lectura",
        " sistema_cuentas : completo ",
        "sistema_cuentas:completo, lectura:completo",
    ],
)
@pytest.mark.parametrize("apagada", ["CE_FUNCIONES_MODO", "CE_ALMACEN_MODO"])
def test_validador_espacios_y_orden_no_esquivan_la_regla(grupos: str, apagada: str) -> None:
    env = {k: v for k, v in _REAL.items() if k != apagada}
    assert not _arranca({**env, VAR_GRUPOS_API: grupos})
    assert _arranca({**_REAL, VAR_GRUPOS_API: grupos})


def test_validador_valores_con_espacios_se_aceptan_y_mayusculas_se_rechazan() -> None:
    con_espacios = {
        **_REAL,
        "CE_ENTORNO": " produccion ",
        "CE_FUNCIONES_MODO": " supabase ",
        "CE_ALMACEN_MODO": "supabase ",
    }
    assert _arranca({**con_espacios, VAR_GRUPOS_API: _HOY + ",sistema_cuentas:completo"})
    # Mayúsculas: ya las rechaza la validación de siempre (el valor no existe), con o sin el grupo 4
    assert not _arranca({**_REAL, "CE_FUNCIONES_MODO": "Supabase", VAR_GRUPOS_API: _HOY})
    assert not _arranca({**_REAL, VAR_GRUPOS_API: _HOY + ",Sistema_Cuentas:completo"})
    # Con espacios en el entorno y SIN funciones, la regla sigue valiendo (CE_ENTORNO se recorta antes)
    sin_funciones = {k: v for k, v in con_espacios.items() if k != "CE_FUNCIONES_MODO"}
    assert not _arranca({**sin_funciones, VAR_GRUPOS_API: _HOY + ",sistema_cuentas:completo"})


def test_validador_en_prueba_el_grupo_4_no_exige_funciones() -> None:
    prueba = {
        **{k: v for k, v in _REAL.items() if k not in ("CE_FUNCIONES_MODO", "CE_ALMACEN_MODO", "CE_BD_URL")},
        "CE_ENTORNO": "prueba",
        "CE_SUPABASE_URL": "https://znyodmfsuqegjhaknggt.supabase.co",
    }
    assert _arranca({**prueba, VAR_GRUPOS_API: _HOY + ",sistema_cuentas:completo"})
