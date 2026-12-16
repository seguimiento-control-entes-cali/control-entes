"""B-53 y B-55 por HTTP: qué ve la 3.0 cuando el monitor apaga un grupo, y que sin el monitor nada cambia."""

from __future__ import annotations

import asyncio
import dataclasses
import time
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from control_entes.core import monitor_estado
from control_entes.core.config import Config, ConfigMonitor, GrupoApi, ModoGrupo
from control_entes.core.monitor import MENSAJE_GRUPO_APAGADO, Monitor
from control_entes.core.permisos import acceso_publico
from control_entes.core.registro import FormatoJson
from control_entes.main import crear_app
from tests.conftest import config_de_prueba

ORIGEN = {"Origin": "https://app.ejemplo.test"}
GRUPOS: tuple[tuple[GrupoApi, ModoGrupo], ...] = (("lectura", "completo"), ("planes", "completo"))


class Escritura:
    """Ruta de planes que escribe: cuenta cuántas veces se ejecutó de verdad."""

    def __init__(self) -> None:
        self.hechas = 0

    async def rapida(self) -> dict[str, int]:
        self.hechas += 1
        return {"hechas": self.hechas}

    async def falla(self) -> None:
        raise RuntimeError("ana@ejemplo.com")

    async def lenta(self) -> dict[str, int]:
        await asyncio.sleep(1.5)
        self.hechas += 1
        return {"hechas": self.hechas}


def _app(config: Config, escritura: Escritura) -> FastAPI:
    app = crear_app(config)
    publica = [acceso_publico()]
    app.add_api_route("/api/v1/planes/prueba", escritura.rapida, methods=["POST"], dependencies=publica)
    app.add_api_route("/api/v1/planes/prueba/lenta", escritura.lenta, methods=["POST"], dependencies=publica)
    app.add_api_route("/api/v1/planes/prueba/falla", escritura.falla, methods=["GET"], dependencies=publica)
    app.add_api_route("/api/v1/catalogos/prueba", escritura.rapida, methods=["POST"], dependencies=publica)
    return app


@contextmanager
def _cliente(directorio: Path | None, escritura: Escritura) -> Iterator[TestClient]:
    config = dataclasses.replace(
        config_de_prueba(), grupos_api=GRUPOS, monitor=ConfigMonitor(directorio=directorio) if directorio else None
    )
    with TestClient(_app(config, escritura), raise_server_exceptions=False) as c:
        yield c


def _encender_todo(directorio: Path) -> None:
    for g, _ in GRUPOS:
        monitor_estado.encender(directorio, g, "prueba")


def test_sin_el_monitor_cien_errores_no_cambian_nada() -> None:
    with _cliente(None, Escritura()) as c:
        assert isinstance(c.app, FastAPI)
        assert c.app.state.monitor is None
        assert all(c.get("/api/v1/planes/prueba/falla").status_code == 500 for _ in range(100))
        assert c.get("/api/v1/interruptor").json() == {"grupos": dict(GRUPOS)}
        assert c.post("/api/v1/planes/prueba").status_code == 200


def test_al_quinto_500_el_grupo_responde_503_sin_ejecutar_y_el_otro_sigue(tmp_path: Path) -> None:
    _encender_todo(tmp_path)
    escritura = Escritura()
    with _cliente(tmp_path, escritura) as c:
        assert c.get("/api/v1/interruptor").json() == {"grupos": dict(GRUPOS)}
        assert [c.get("/api/v1/planes/prueba/falla").status_code for _ in range(5)] == [500] * 5

        r = c.post("/api/v1/planes/prueba", headers=ORIGEN, content=b"x" * 1000)
        assert r.status_code == 503
        assert escritura.hechas == 0  # la 3.0 la puede repetir en Supabase sin doble guardado
        # lo que la 3.0 necesita para saberlo (frontend/src/datos/api/cliente.ts, clasificar) y para poder leerlo
        assert r.headers["content-type"] == "application/problem+json"
        assert (r.json()["codigo"], r.json()["detail"]) == ("red", MENSAJE_GRUPO_APAGADO)
        assert r.headers["access-control-allow-origin"] == ORIGEN["Origin"]
        assert r.json()["id_peticion"]

        assert c.get("/api/v1/interruptor").json() == {"grupos": {"lectura": "completo"}}
        assert c.post("/api/v1/catalogos/prueba").json() == {"hechas": 1}
        assert c.get("/salud").status_code == 200
        assert c.get("/api/v1/identidad/yo").status_code == 401  # sin grupo: ni se vigila ni se apaga


def test_una_escritura_en_curso_termina_aunque_el_grupo_se_apague(tmp_path: Path) -> None:
    """Se apaga con una escritura a medias: termina, responde 200 y se hizo UNA vez."""
    _encender_todo(tmp_path)
    escritura = Escritura()
    with _cliente(tmp_path, escritura) as c:
        with ThreadPoolExecutor(1) as hilo:
            en_curso = hilo.submit(c.post, "/api/v1/planes/prueba/lenta")
            time.sleep(0.5)
            for _ in range(5):
                c.get("/api/v1/planes/prueba/falla")
            assert c.post("/api/v1/planes/prueba").status_code == 503
            assert escritura.hechas == 0
            r = en_curso.result(10)
        assert (r.status_code, r.json()) == (200, {"hechas": 1})


def test_apagar_y_encender_a_mano_sin_reiniciar(tmp_path: Path) -> None:
    _encender_todo(tmp_path)
    with _cliente(tmp_path, Escritura()) as c:

        def esperar(grupos: dict[str, str]) -> float:
            inicio = time.monotonic()
            while c.get("/api/v1/interruptor").json() != {"grupos": grupos}:
                assert time.monotonic() - inicio < 5
                time.sleep(0.02)
            return time.monotonic() - inicio

        monitor_estado.apagar(tmp_path, "lectura", "pausa", "persona")
        apagado = esperar({"planes": "completo"})
        monitor_estado.encender(tmp_path, "lectura", "listo")
        encendido = esperar(dict(GRUPOS))
        print(f"\nB-55: a mano, apagado visto en {apagado:.2f} s y encendido en {encendido:.2f} s")  # noqa: T201 (medida de B-55)


def test_una_falla_del_monitor_no_tumba_la_peticion(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _encender_todo(tmp_path)

    def roto(*_: object) -> None:
        raise ZeroDivisionError

    monkeypatch.setattr(Monitor, "terminar", roto)
    with _cliente(tmp_path, Escritura()) as c:
        assert c.post("/api/v1/planes/prueba").json() == {"hechas": 1}


def test_sin_directorio_el_servidor_arranca_con_todo_apagado(tmp_path: Path) -> None:
    with _cliente(tmp_path / "no-existe", Escritura()) as c:
        assert c.get("/salud").status_code == 200
        assert c.get("/api/v1/interruptor").json() == {"grupos": {}}


def test_el_registro_del_apagado_no_lleva_datos_de_la_peticion(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    _encender_todo(tmp_path)
    with _cliente(tmp_path, Escritura()) as c:
        for _ in range(5):
            c.get("/api/v1/planes/prueba/falla?correo=ana@ejemplo.com", headers={"Authorization": "Bearer secreto"})
        c.post("/api/v1/planes/cedula-123")
    formato = FormatoJson()
    lineas = [formato.format(r) for r in caplog.records]
    texto = "\n".join(x for x in lineas if "monitor_" in x or '"estado": 503' in x)
    assert '"evento": "monitor_grupo_apagado", "grupo": "planes", "motivo": "errores"' in texto
    assert '"ruta": "/api/v1/planes"' in texto
    for prohibido in ("ana@", "secreto", "cedula"):
        assert prohibido not in texto
