"""Lectura condicional del histórico (ETag / 304; docs/backend/RENDIMIENTO_X100.md §6), sin base. La huella real (la
calcula PostgreSQL) se prueba en ``tests/integracion/test_historico_api.py``."""

from __future__ import annotations

import hashlib
import json
from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import asynccontextmanager
from dataclasses import asdict, replace
from datetime import date, timedelta
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

from control_entes.core.sesion import Rol
from control_entes.core.sql_permitido import revisar_sql
from control_entes.main import crear_app
from control_entes.modules.historico.api import rutas as rutas_historico
from control_entes.modules.historico.dominio.modelos import (
    VERSION_DE_LOS_CIERRES,
    CierreApp,
    DatosApp,
    RadicadoHistorico,
    aplicar_cierre,
    huella_de_cierres,
)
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
    app = DatosApp([], "2026-12-28")
    antes = huella_de_cierres([], "consulta", app)
    assert huella_de_cierres([], "otra consulta", app) != antes
    monkeypatch.setattr("control_entes.modules.historico.dominio.modelos.VERSION_DE_LOS_CIERRES", 3)
    assert huella_de_cierres([], "consulta", app) != antes


def test_la_consulta_de_la_huella_pasa_la_lista_blanca() -> None:
    assert not revisar_sql(repositorio_bd._SQL_HUELLA)


def test_si_cambia_el_resultado_de_un_cierre_hay_que_subir_la_version() -> None:
    """``aplicar_cierre`` y los días hábiles (festivos) no están en la consulta: si cambian sin subir la versión, una
    pestaña abierta seguiría recibiendo 304 con las cifras viejas. Si esta prueba falla: suba VERSION_DE_LOS_CIERRES y
    copie aquí la pareja nueva."""
    recibos = [None, "2024-01-02", "2026-03-27", "2026-11-13"]
    dias = [(date(2024, 1, 1) + timedelta(days=n)).isoformat() for n in range(4 * 366)]
    filas = [RadicadoHistorico(0, 2026, "R", "E", "O", r, "D", "", "A", 5, r, None, None, 0, 2, 7, 8) for r in recibos]
    huella = hashlib.sha256()
    for fila in filas:
        for dia in dias:
            huella.update(json.dumps(asdict(aplicar_cierre(fila, dia, "S")), ensure_ascii=False).encode())
    # 2 (27-dic-2026): estados a hoy y lo de la app; la fila trae además ``regApp`` (por eso cambió la huella)
    assert (VERSION_DE_LOS_CIERRES, huella.hexdigest()[:16]) == (2, "544edd2034d1c1f9")


@pytest.mark.anyio
async def test_la_huella_se_lee_antes_que_las_filas_y_con_la_misma_no_se_arma_la_lista() -> None:
    """Al revés, un cambio confirmado entre las dos consultas dejaría la lista VIEJA con la etiqueta NUEVA: el cliente
    recibiría 304 y no vería el cambio hasta recargar la página."""
    pedidas: list[str] = []

    class _Bd:
        async def fetch(self, sql: str, *_: object) -> list[Any]:
            pedidas.append(sql)
            return []

        async def fetchval(self, sql: str, *_: object) -> str:
            pedidas.append(sql)
            return "2026-12-28" if sql == repositorio_bd._SQL_HOY else "a" * 32

        async def fetchrow(self, sql: str, *_: object) -> None:
            pedidas.append(sql)

    class _Transacciones:
        @asynccontextmanager
        async def abrir(self, **_: object) -> AsyncIterator[_Bd]:
            yield _Bd()

    repositorio = repositorio_bd.RepositorioHistoricoBd(cast(Any, _Transacciones()))
    lista, _, app, etiqueta = await repositorio.leer_json(None)
    assert lista is not None
    assert app == DatosApp([], "2026-12-28")
    antes_de_la_huella = [repositorio_bd._SQL_CIERRES, repositorio_bd._SQL_HOY, repositorio_bd._SQL_MANUALES]
    assert pedidas == [*antes_de_la_huella, repositorio_bd._SQL_HUELLA, repositorio_bd._SQL_HISTORICO_JSON]
    pedidas.clear()
    assert await repositorio.leer_json(etiqueta) == (None, [], app, etiqueta)
    assert pedidas == [*antes_de_la_huella, repositorio_bd._SQL_HUELLA]
