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
