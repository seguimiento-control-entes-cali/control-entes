"""Histórico por partes (por vigencia y por páginas; docs/backend/RENDIMIENTO_X100.md §5), sin base.

Lo que se comprueba aquí (la prueba contra PostgreSQL real está en ``tests/integracion/test_historico_api.py``):

* ``recortar`` (el camino fila por fila) y ``radicados_en_json`` con una parte (el camino armado en la base, con el
  repositorio en memoria) dan una PARTE EXACTA de la lista completa: unir las páginas da los MISMOS bytes de filas, las
  filas de una vigencia son las de la lista completa con esa ``v`` y el corte de la lista completa es el mayor de los
  cortes de sus partes;
* la consulta de la parte arma cada fila con el MISMO texto SQL que la consulta de la lista completa (si alguien cambia
  una y no la otra, esta prueba falla);
* la ruta: sin parámetros llama EXACTAMENTE lo de siempre; con cualquiera de ellos, la parte (con los valores por
  defecto) por el mismo camino rápido o lento que la lista completa; los parámetros fuera de rango dan 422 antes de
  tocar la base.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

from control_entes.core.sesion import Rol
from control_entes.main import crear_app
from control_entes.modules.historico.api import rutas as rutas_historico
from control_entes.modules.historico.aplicacion import casos
from control_entes.modules.historico.dominio.modelos import (
    CierreApp,
    DatosApp,
    FilaHistoricoBd,
    LecturaCondicional,
    Parte,
    RadicadoHistorico,
    Radicados,
    RequerimientoManual,
    fecha_de_corte,
    recortar,
)
from control_entes.modules.historico.infraestructura import repositorio_bd
from control_entes.shared import enmascarado
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba
from tests.unit.test_enmascarado import ASUNTO
from tests.unit.test_historico import HOY, _bd, _RepositorioEnMemoria

pytestmark = pytest.mark.anyio
API = "/api/v1/historico/radicados"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def _filas() -> list[FilaHistoricoBd]:
    """Vigencias intercaladas (como el volumen ×100 de B-44 y como queda tras recargar una vigencia vieja), cierres que
    aplican en varias vigencias, una fila sin recibo y respuestas de fechas distintas para que el corte cambie."""
    filas: list[FilaHistoricoBd] = []
    for n in range(23):
        vig = 2021 + (n * 7) % 4
        opo = ("Sin respuesta (vencida)", "A tiempo", "Pendiente en término", "Tardía")[n % 4]
        respondida = opo in ("A tiempo", "Tardía")
        filas.append(
            _bd(
                f"R{n}",
                opo,
                vigencia=vig,
                fecha_recibo=None if n == 5 else f"{vig}-0{1 + n % 9}-1{n % 10}",
                fecha_respuesta=f"{vig}-1{n % 3}-0{1 + n % 9}" if respondida else None,
                respondio="Sí" if respondida else "No",
                fecha_maxima=f"{vig}-0{2 + n % 7}-2{n % 8}",
            )
        )
    return filas


def _cierres() -> list[CierreApp]:
    """Cierres de la app: unos aplican (sin respuesta o pendiente) y otros no (ya respondidas)."""
    cierres = []
    for n in (0, 2, 6, 9, 13, 14, 22):
        vig = 2021 + (n * 7) % 4
        cierres.append(CierreApp(f"{vig}||R{n}|Dep A", f"20260000004{n:02d}", f"2026-1{n % 3}-1{n % 9}"))
    return cierres


def _filas_de(cuerpo: bytes) -> list[tuple[int, str]]:
    """(``i``, texto EXACTO de la fila) de una respuesta ``{"filas":[...],"corte":...}``: cada fila se toma tal cual
    de los bytes con ``raw_decode`` (sin volver a escribirla)."""
    texto = cuerpo.decode("utf-8")
    prefijo = '{"filas":['
    assert texto.startswith(prefijo)
    decodificador = json.JSONDecoder()
    pos, salida = len(prefijo), []
    while texto[pos] != "]":
        objeto, fin = decodificador.raw_decode(texto, pos)
        salida.append((int(objeto["i"]), texto[pos:fin]))
        pos = fin + (1 if texto[fin] == "," else 0)
    assert texto[pos:].startswith('],"corte":')
    return salida


def _corte(cuerpo: bytes) -> str:
    return str(json.loads(cuerpo)["corte"])


async def _completa(repo: _RepositorioEnMemoria) -> bytes:
    cuerpo = (await casos.radicados_json(repo)).cuerpo
    assert cuerpo is not None
    return cuerpo


async def _paginas(repo: _RepositorioEnMemoria, vigencia: int | None, limite: int) -> list[bytes]:
    paginas, desde = [], 0
    while True:
        cuerpo = await casos.radicados_json_parte(repo, Parte(vigencia=vigencia, desde=desde, limite=limite))
        paginas.append(cuerpo)
        filas = _filas_de(cuerpo)
        if len(filas) < limite:
            return paginas
        desde = filas[-1][0] + 1


@pytest.mark.parametrize("limite", [1, 2, 5, 7, 22, 23, 24, 1000])
async def test_unir_las_paginas_da_los_mismos_bytes_que_la_lista_completa(limite: int) -> None:
    repo = _RepositorioEnMemoria(_filas(), _cierres())
    completa = await _completa(repo)
    paginas = await _paginas(repo, None, limite)
    filas = [f for p in paginas for f in _filas_de(p)]
    assert [f for _, f in filas] == [f for _, f in _filas_de(completa)]
    # Bytes: las filas de las páginas, unidas con «,», son EXACTAMENTE el texto de filas de la lista completa
    assert ",".join(f for _, f in filas).encode() == completa[len(b'{"filas":[') : completa.rindex(b'],"corte":')]
    assert max(_corte(p) for p in paginas) == _corte(completa)
    assert all(len(_filas_de(p)) == limite for p in paginas[:-1])


async def test_con_registrados_en_la_app_las_paginas_traen_solo_las_filas_del_excel() -> None:
    """Fallas 11 y 12: la lista completa agrega al final lo registrado a mano en la app; las partes traen solo las filas
    del Excel (con los mismos bytes y estados a hoy), así que unir las páginas da la lista completa sin esas filas."""
    manuales = [
        RequerimientoManual(
            "2026EE000901", 2026, "Ente", "Dep A", "Asunto", "2026-11-02", "2026-11-23", "abierto", None, None
        ),
        RequerimientoManual(
            "r1", 2022, None, "Dep A", "Ya en el Excel", "2022-01-01", "2022-02-01", "abierto", None, None
        ),
    ]
    repo = _RepositorioEnMemoria(_filas(), _cierres(), DatosApp(manuales, HOY))
    completa = await _completa(repo)
    filas = [f for p in await _paginas(repo, None, 5) for f in _filas_de(p)]
    del_excel = [(i, f) for i, f in _filas_de(completa) if not json.loads(f)["regApp"]]
    assert filas == del_excel
    de_la_app = [json.loads(f) for _, f in _filas_de(completa) if json.loads(f)["regApp"]]
    assert [(f["orfE"], f["i"]) for f in de_la_app] == [("2026EE000901", len(_filas()))]  # R1 ya estaba: no se repite


@pytest.mark.parametrize("limite", [1, 3, 1000])
async def test_cada_vigencia_trae_exactamente_sus_filas_de_la_lista_completa(limite: int) -> None:
    repo = _RepositorioEnMemoria(_filas(), _cierres())
    completa = await _completa(repo)
    por_i = dict(_filas_de(completa))
    vigencias = {json.loads(f)["v"] for f in por_i.values()}
    juntas: dict[int, str] = {}
    cortes = []
    for v in sorted(vigencias):
        paginas = await _paginas(repo, v, limite)
        filas = [f for p in paginas for f in _filas_de(p)]
        assert filas == [(i, f) for i, f in _filas_de(completa) if json.loads(f)["v"] == v]
        assert not set(juntas) & {i for i, _ in filas}  # una fila no aparece en dos vigencias
        juntas.update(filas)
        cortes += [_corte(p) for p in paginas]
    assert juntas == por_i  # todas las vigencias juntas = la lista completa, fila por fila y byte por byte
    assert max(cortes) == _corte(completa)
    assert await casos.radicados_json_parte(repo, Parte(vigencia=1999, desde=0, limite=10)) == (
        b'{"filas":[],"corte":"","hoy":"' + HOY.encode() + b'"}'
    )


@pytest.mark.parametrize(
    "parte",
    [Parte(None, 0, 5), Parte(None, 7, 3), Parte(2022, 0, 100), Parte(2023, 11, 2), Parte(None, 999, 5)],
    ids=str,
)
async def test_los_dos_caminos_dan_la_misma_parte(parte: Parte) -> None:
    """``recortar`` (fila por fila, el camino cuando hay asunto que ocultar) = la parte armada «en la base»."""
    repo = _RepositorioEnMemoria(_filas(), _cierres())
    lenta = await casos.radicados_parte(repo, parte)
    rapida = json.loads(await casos.radicados_json_parte(repo, parte))
    assert rapida == {"filas": [_dict(r) for r in lenta.filas], "corte": lenta.corte, "hoy": lenta.hoy}
    assert lenta.hoy == HOY


@pytest.mark.parametrize(
    "parte",
    [Parte(None, 0, 1000), Parte(2026, 0, 1000), Parte(None, 999, 5)],
    ids=str,
)
async def test_con_registrados_en_la_app_los_dos_caminos_dan_la_misma_parte(parte: Parte) -> None:
    """Validador del PR #265: con lo registrado en la app, ``recortar`` (camino fila por fila, roles con asunto oculto)
    tampoco debe traer esas filas en una parte: si las trajera, un secretario y un administrador verían partes
    distintas de la misma lista (la parte armada «en la base» nunca las trae, ``con_manuales=False``)."""
    manuales = [
        RequerimientoManual(
            "2026EE000901", 2026, "Ente", "Dep A", "Asunto", "2026-11-02", "2026-11-23", "abierto", None, None
        ),
    ]
    repo = _RepositorioEnMemoria(_filas(), _cierres(), DatosApp(manuales, HOY))
    lenta = await casos.radicados_parte(repo, parte)
    rapida = json.loads(await casos.radicados_json_parte(repo, parte))
    assert not any(r.regApp for r in lenta.filas)
    assert rapida == {"filas": [_dict(r) for r in lenta.filas], "corte": lenta.corte, "hoy": lenta.hoy}


def _dict(r: RadicadoHistorico) -> dict[str, Any]:
    return {k: getattr(r, k) for k in r.__dataclass_fields__}


def test_recortar_filtra_por_vigencia_posicion_y_limite_y_calcula_el_corte_de_la_parte() -> None:
    filas = [
        RadicadoHistorico(
            i, 2020 + i % 2, None, "—", None, f"202{i}-01-01", "O", "", None, None, None, None, None, 2, 0, None, None
        )
        for i in range(6)
    ]
    todo = Radicados(filas, fecha_de_corte(filas))
    assert [r.i for r in recortar(todo, Parte(None, 0, 100)).filas] == [0, 1, 2, 3, 4, 5]
    assert [r.i for r in recortar(todo, Parte(None, 2, 3)).filas] == [2, 3, 4]
    assert [r.i for r in recortar(todo, Parte(2021, 0, 100)).filas] == [1, 3, 5]
    assert [r.i for r in recortar(todo, Parte(2021, 2, 1)).filas] == [3]
    assert recortar(todo, Parte(2020, 1, 1)).corte == "2022-01-01"
    assert recortar(todo, Parte(None, 6, 5)) == Radicados([], "")


def test_la_consulta_de_la_parte_arma_cada_fila_igual_que_la_de_la_lista_completa() -> None:
    """Mismo texto SQL desde ``select string_agg`` hasta la lectura de las columnas: solo cambia de dónde salen las
    filas (la parte numera todas y lee enteras solo las suyas)."""
    completa = repositorio_bd._SQL_HISTORICO_JSON
    parte = repositorio_bd._SQL_HISTORICO_JSON_PARTE
    corte = " from (select h.id as hid,"
    assert completa.split(corte)[0] == parte.split(corte)[0]
    columnas = "h.dias_habiles_responder,"
    assert completa.split(columnas)[1].split(" from ")[0] == parte.split(columnas)[1].split(" from ")[0]
    # La posición es la de TODAS las filas visibles (no solo las de la parte): row_number sobre la tabla sin filtrar
    assert "row_number() over (order by x.id) - 1 as pos from public.historico_requerimientos x)" in parte
    assert "where pos >= $2 and ($3::int is null or nvig = $3) order by nid limit $4" in parte


# --- La ruta ---------------------------------------------------------------------------------------------------------


class _PoolFalso:
    """Las rutas solo guardan el pool en el repositorio; los casos de uso reemplazados no lo usan."""


@pytest.fixture
def cliente_y_tokens() -> Iterator[tuple[TestClient, dict[Rol, dict[str, str]]]]:
    perfiles = PerfilesSimulados()
    app = crear_app(
        config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles, pool=cast(Any, _PoolFalso())
    )
    tokens = {rol: cabecera(token_de(perfiles.agregar(rol))) for rol in Rol}
    with TestClient(app) as cliente:
        yield cliente, tokens


class _Llamadas:
    """Reemplaza los cuatro casos de uso de lectura y anota cuál se llamó y con qué parte."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.hechas: list[tuple[str, Parte | None]] = []
        fila = RadicadoHistorico(
            0, 2026, "R", "E", None, None, "O", "", ASUNTO, None, None, None, None, 2, 0, None, None
        )
        lista = Radicados([fila], "")

        async def completa_json(_repo: object, _conocida: str | None) -> LecturaCondicional:
            self.hechas.append(("radicados_json", None))
            return LecturaCondicional("a" * 32, b'{"filas":[],"corte":""}')

        async def parte_json(_repo: object, parte: Parte) -> bytes:
            self.hechas.append(("radicados_json_parte", parte))
            return b'{"filas":[],"corte":"parte"}'

        async def completa(_repo: object) -> Radicados:
            self.hechas.append(("radicados", None))
            return lista

        async def parte_lenta(_repo: object, parte: Parte) -> Radicados:
            self.hechas.append(("radicados_parte", parte))
            return lista

        monkeypatch.setattr(casos, "radicados_json", completa_json)
        monkeypatch.setattr(casos, "radicados_json_parte", parte_json)
        monkeypatch.setattr(casos, "radicados", completa)
        monkeypatch.setattr(casos, "radicados_parte", parte_lenta)


MAXIMO = rutas_historico.LIMITE_MAXIMO


@pytest.mark.parametrize(
    ("consulta", "esperado"),
    [
        ({}, ("radicados_json", None)),
        ({"otro": "1"}, ("radicados_json", None)),  # un parámetro desconocido no cambia nada (como antes)
        ({"vigencia": 2026}, ("radicados_json_parte", Parte(2026, 0, MAXIMO))),
        ({"desde": 0}, ("radicados_json_parte", Parte(None, 0, MAXIMO))),
        ({"limite": 10}, ("radicados_json_parte", Parte(None, 0, 10))),
        ({"vigencia": 2021, "desde": 40, "limite": MAXIMO}, ("radicados_json_parte", Parte(2021, 40, MAXIMO))),
    ],
    ids=["sin_parametros", "desconocido", "vigencia", "desde", "limite", "los_tres"],
)
@pytest.mark.parametrize("rol", list(Rol))
def test_sin_parametros_la_ruta_hace_lo_de_siempre_y_con_ellos_pide_la_parte(
    cliente_y_tokens: tuple[TestClient, dict[Rol, dict[str, str]]],
    monkeypatch: pytest.MonkeyPatch,
    rol: Rol,
    consulta: dict[str, Any],
    esperado: tuple[str, Parte | None],
) -> None:
    cliente, tokens = cliente_y_tokens
    llamadas = _Llamadas(monkeypatch)
    r = cliente.get(API, params=consulta, headers=tokens[rol])
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/json"
    assert llamadas.hechas == [esperado]


@pytest.mark.parametrize(
    "consulta",
    [
        {"limite": 0},
        {"limite": MAXIMO + 1},
        {"limite": -1},
        {"desde": -1},
        {"desde": 2_147_483_648},
        {"vigencia": 0},
        {"vigencia": 10_000},
        {"vigencia": "2026a"},
        {"desde": "1.5"},
        {"limite": "mil"},
    ],
    ids=str,
)
def test_parametros_fuera_de_rango_dan_422_sin_tocar_la_base(
    cliente_y_tokens: tuple[TestClient, dict[Rol, dict[str, str]]],
    monkeypatch: pytest.MonkeyPatch,
    consulta: dict[str, Any],
) -> None:
    cliente, tokens = cliente_y_tokens
    llamadas = _Llamadas(monkeypatch)
    r = cliente.get(API, params=consulta, headers=tokens[Rol.ADMIN])
    assert r.status_code == 422, r.text
    assert r.headers["content-type"].startswith("application/problem+json")
    assert llamadas.hechas == []


def test_sin_sesion_la_parte_tambien_responde_401(
    cliente_y_tokens: tuple[TestClient, dict[Rol, dict[str, str]]],
) -> None:
    cliente, _ = cliente_y_tokens
    assert cliente.get(API, params={"vigencia": 2026}).status_code == 401


@pytest.mark.parametrize("rol", list(Rol))
def test_con_asunto_que_ocultar_la_parte_va_por_el_camino_fila_por_fila_y_lo_oculta(
    cliente_y_tokens: tuple[TestClient, dict[Rol, dict[str, str]]], monkeypatch: pytest.MonkeyPatch, rol: Rol
) -> None:
    cliente, tokens = cliente_y_tokens
    monkeypatch.setattr(
        enmascarado, "POLITICA_ASUNTO_VIGENTE", enmascarado.PoliticaAsunto(nombre="oculta", completo={})
    )
    llamadas = _Llamadas(monkeypatch)
    r = cliente.get(API, params={"vigencia": 2026, "limite": 5}, headers=tokens[rol])
    assert r.status_code == 200, r.text
    assert llamadas.hechas == [("radicados_parte", Parte(2026, 0, 5))]
    assert r.json()["filas"][0]["asu"] == enmascarado.ocultar_datos_personales(ASUNTO)
    assert r.json()["filas"][0]["asu"] != ASUNTO


def test_el_openapi_declara_los_tres_parametros_opcionales_con_sus_limites() -> None:
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=PerfilesSimulados())
    operacion = app.openapi()["paths"][API]["get"]
    parametros = {p["name"]: p for p in operacion["parameters"]}
    condicional = parametros.pop("If-None-Match")  # lectura condicional (§6)
    assert (condicional["in"], condicional.get("required", False)) == ("header", False)
    assert set(parametros) == {"vigencia", "desde", "limite"}
    assert all(p["in"] == "query" and not p.get("required", False) for p in parametros.values())

    def limites(nombre: str) -> tuple[Any, Any]:
        entero = next(s for s in parametros[nombre]["schema"]["anyOf"] if s.get("type") == "integer")
        return entero["minimum"], entero["maximum"]

    assert limites("vigencia") == (1, 9999)
    assert limites("desde") == (0, 2_147_483_647)
    assert limites("limite") == (1, MAXIMO)
    # La respuesta sigue siendo la misma {filas, corte} de la 3.0
    esquema = operacion["responses"]["200"]["content"]["application/json"]["schema"]
    assert esquema == {"$ref": "#/components/schemas/RadicadosRespuesta"}
