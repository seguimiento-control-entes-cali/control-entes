"""Lectura condicional del histórico (ETag / 304; docs/backend/RENDIMIENTO_X100.md §6), sin base. La huella real (la
calcula PostgreSQL) se prueba en ``tests/integracion/test_historico_api.py``."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from dataclasses import replace
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

from control_entes.core.sesion import Rol
from control_entes.core.sql_permitido import revisar_sql
from control_entes.main import crear_app
from control_entes.modules.historico.api import rutas as rutas_historico
from control_entes.modules.historico.dominio.modelos import CierreApp, huella_de_cierres
from control_entes.modules.historico.infraestructura import repositorio_bd
from control_entes.shared import enmascarado
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba
from tests.unit.test_historico import _bd, _RepositorioEnMemoria

API = "/api/v1/historico/radicados"
ORIGEN = "https://ejemplo.prueba"


@pytest.fixture
def repo() -> _RepositorioEnMemoria:
    return _RepositorioEnMemoria(
        [_bd("R1", "A tiempo", vigencia=2026), _bd("R2", "Sin respuesta (vencida)", vigencia=2026)],
        [CierreApp("2026||R2|Dep A", "20260000000001", "2026-12-01")],
    )


@pytest.fixture
def pedir(repo: _RepositorioEnMemoria, monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    monkeypatch.setattr(rutas_historico, "_repositorio", lambda *_: repo)
    perfiles = PerfilesSimulados()
    config = replace(config_de_prueba(), origenes_permitidos=(ORIGEN,))
    app = crear_app(config, verificador=VerificadorSimulado(), perfiles=perfiles, pool=cast(Any, object()))
    sesion = cabecera(token_de(perfiles.agregar(Rol.CONTROL_INTERNO)))
    with TestClient(app) as cliente:

        def _pedir(etiqueta: str | None = None, consulta: str = "") -> Any:
            extra = {} if etiqueta is None else {"If-None-Match": etiqueta}
            return cliente.get(API + consulta, headers={**sesion, "Origin": ORIGEN, **extra})

        salida: Any = _pedir
        salida.cliente = cliente
        yield salida


def test_sin_cambios_responde_304_sin_cuerpo_y_con_la_misma_etiqueta(pedir: Any) -> None:
    primera = pedir()
    assert primera.status_code == 200
    etiqueta = primera.headers["etag"]
    for enviada in (etiqueta, "W/" + etiqueta, f'"otra", {etiqueta}'):
        r = pedir(enviada)
        assert (r.status_code, r.content, r.headers["etag"]) == (304, b"", etiqueta), enviada
        assert r.headers["cache-control"] == "no-store"  # nadie guarda la respuesta en disco


@pytest.mark.parametrize("enviada", ["*", "", '"x"', "a" * 32, '"' + "0" * 32 + "-" + "0" * 32 + '"'])
def test_con_una_etiqueta_ajena_o_mal_escrita_responde_la_lista_completa(pedir: Any, enviada: str) -> None:
    r = pedir(enviada)
    assert r.status_code == 200
    assert r.content == pedir().content


def test_cualquier_cambio_en_las_filas_o_en_los_cierres_cambia_la_etiqueta(
    pedir: Any, repo: _RepositorioEnMemoria
) -> None:
    vistas = [pedir().headers["etag"]]
    cambios: list[Callable[[], object]] = [
        lambda: repo.filas.append(_bd("R3", "Tardía", vigencia=2025)),
        lambda: repo.filas.pop(0),
        lambda: repo.filas.__setitem__(0, replace(repo.filas[0], asunto="otro asunto")),  # la fila CON cierre
        lambda: repo.cierres.__setitem__(0, replace(repo.cierres[0], fecha_cierre="2026-12-02")),
        lambda: repo.cierres.__setitem__(0, replace(repo.cierres[0], orfeo_salida="20260000000002")),
        lambda: repo.cierres.clear(),
    ]
    for cambiar in cambios:
        antes = pedir().content
        cambiar()
        r = pedir(vistas[-1])
        assert r.status_code == 200
        assert r.content != antes
        assert r.headers["etag"] not in vistas
        vistas.append(r.headers["etag"])


def test_una_parte_y_el_asunto_oculto_no_usan_la_etiqueta(pedir: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    etiqueta = pedir().headers["etag"]
    parte = pedir(etiqueta, "?vigencia=2026")
    assert parte.status_code == 200
    assert "etag" not in parte.headers
    monkeypatch.setattr(enmascarado, "POLITICA_ASUNTO_VIGENTE", enmascarado.PoliticaAsunto("oculta", {}))
    oculta = pedir(etiqueta)
    assert oculta.status_code == 200  # si P-09 empieza a ocultar el asunto, nadie se queda con la lista vieja
    assert "etag" not in oculta.headers


def test_el_navegador_puede_mandar_y_leer_la_etiqueta_desde_la_3_0(pedir: Any) -> None:
    previo = pedir.cliente.options(
        API,
        headers={
            "Origin": ORIGEN,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization,if-none-match",
        },
    )
    assert previo.status_code == 200, previo.text
    assert "if-none-match" in previo.headers["access-control-allow-headers"].lower()
    for r in (pedir(), pedir(pedir().headers["etag"])):
        assert r.headers["access-control-allow-origin"] == ORIGEN
        assert "etag" in r.headers["access-control-expose-headers"].lower()


def test_la_etiqueta_depende_de_la_version_y_de_la_consulta(monkeypatch: pytest.MonkeyPatch) -> None:
    """Una versión nueva del backend que arme distinto las filas o los cierres no reutiliza listas viejas."""
    antes = huella_de_cierres([], "consulta")
    assert huella_de_cierres([], "otra consulta") != antes
    monkeypatch.setattr("control_entes.modules.historico.dominio.modelos.VERSION_DE_LOS_CIERRES", 2)
    assert huella_de_cierres([], "consulta") != antes


def test_la_consulta_de_la_huella_pasa_la_lista_blanca() -> None:
    assert not revisar_sql(repositorio_bd._SQL_HUELLA)
