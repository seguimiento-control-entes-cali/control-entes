"""B-32, sin base: el backend calcula el histórico IGUAL que la 3.0 y la ruta de carga revisa el cuerpo.

* Paridad: ``paridad_historico.json`` lo generó ``generar_paridad_historico.mjs`` ejecutando el TypeScript de la 3.0
  (``frontend/src/dominio/historico.ts``, ``dias-habiles.ts``, ``fechas.ts``). Si alguien cambia esos archivos, la
  huella guardada deja de coincidir y esta prueba falla hasta volver a generarlo y revisar el backend.
* La ruta ``POST /api/v1/historico/cargas``: solo admin (el filtro), cuerpo cerrado (campos desconocidos, fechas y
  enteros mal escritos → 422 ANTES de tocar la base) y límite de frecuencia (429).
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import asdict
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from control_entes.core.sesion import Rol
from control_entes.main import crear_app
from control_entes.modules.historico.aplicacion import casos
from control_entes.modules.historico.dominio import dias_habiles
from control_entes.modules.historico.dominio.modelos import (
    Carga,
    CierreApp,
    FilaCarga,
    FilaHistoricoBd,
    ResultadoCarga,
    carga_como_json,
    resultado_desde_json,
)
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import RAIZ_REPOSITORIO, config_de_prueba

PARIDAD = Path(__file__).with_name("paridad_historico.json")
DATOS: dict[str, Any] = json.loads(PARIDAD.read_text(encoding="utf-8"))
API = "/api/v1/historico"


def _huella(texto: str) -> str:
    return hashlib.sha256(texto.replace("\r\n", "\n").encode("utf-8")).hexdigest()


# --- Paridad con el TypeScript de la 3.0 ---------------------------------------------------------------------------


@pytest.mark.parametrize("ruta", sorted(DATOS["fuentes"]))
def test_el_typescript_de_la_3_0_no_cambio_desde_que_se_genero_la_paridad(ruta: str) -> None:
    actual = _huella((RAIZ_REPOSITORIO / ruta).read_text(encoding="utf-8"))
    assert actual == DATOS["fuentes"][ruta], (
        f"{ruta} cambió: vuelva a generar tests/unit/paridad_historico.json (generar_paridad_historico.mjs) y revise "
        "modules/historico/dominio/ para que el backend siga calculando lo mismo que la 3.0."
    )


@pytest.mark.parametrize("anio", sorted(DATOS["festivos"]))
def test_festivos_iguales_a_la_3_0(anio: str) -> None:
    assert sorted(dias_habiles.festivos_colombia(int(anio))) == DATOS["festivos"][anio]


def test_la_ley_2578_de_2026_agrega_el_9_de_julio_trasladable_solo_desde_2026() -> None:
    assert "2026-07-13" in dias_habiles.festivos_colombia(2026)  # 9-jul-2026 es jueves: pasa al lunes 13
    assert "2025-07-14" not in dias_habiles.festivos_colombia(2025)  # 9-jul-2025 (miércoles): aún no era festivo


@pytest.mark.parametrize("caso", DATOS["habiles"], ids=lambda c: f"{c['desde']}..{c['hasta']}")
def test_dias_habiles_entre_iguales_a_la_3_0(caso: dict[str, Any]) -> None:
    assert dias_habiles.habiles_entre(caso["desde"], caso["hasta"]) == caso["n"]


def test_habiles_entre_con_fecha_final_vacia_da_cero_como_la_3_0() -> None:
    assert dias_habiles.habiles_entre("2026-10-01", "") == 0


def _filas_bd() -> list[FilaHistoricoBd]:
    return [FilaHistoricoBd(**f) for f in DATOS["casos"]["filas_bd"]]


def _cierres() -> list[CierreApp]:
    return [CierreApp(**c) for c in DATOS["casos"]["cierres"]]


def _como_3_0(filas: list[Any]) -> list[dict[str, Any]]:
    """La 3.0 omite ``cerradaApp`` cuando es falsa; el backend la manda siempre en ``false``."""
    salida = []
    for f in filas:
        d = asdict(f)
        if not d["cerradaApp"]:
            del d["cerradaApp"]
        salida.append(d)
    return salida


class _RepositorioEnMemoria:
    def __init__(self, filas: list[FilaHistoricoBd], cierres: list[CierreApp]) -> None:
        self.filas = filas
        self.cierres = cierres
        self.cargas: list[Carga] = []

    async def leer(self) -> tuple[list[FilaHistoricoBd], list[CierreApp]]:
        return self.filas, self.cierres

    async def cargar(self, carga: Carga) -> ResultadoCarga:
        self.cargas.append(carga)
        return resultado_desde_json({"registros": len(carga.filas)})


@pytest.mark.anyio
async def test_radicados_sin_cierres_igual_a_la_3_0() -> None:
    r = await casos.radicados(_RepositorioEnMemoria(_filas_bd(), []))
    esperado = DATOS["casos"]["sin_cierres"]
    assert _como_3_0(r.filas) == esperado["filas"]
    assert r.corte == esperado["corte"]


@pytest.mark.anyio
async def test_radicados_con_cierres_de_la_app_igual_a_la_3_0() -> None:
    """Cubre: cerrada a tiempo, tarde, sin fecha máxima, sin recibo, ya respondida (no se toca), cierre sin pareja."""
    r = await casos.radicados(_RepositorioEnMemoria(_filas_bd(), _cierres()))
    esperado = DATOS["casos"]["con_cierres"]
    assert _como_3_0(r.filas) == esperado["filas"]
    assert r.corte == esperado["corte"]
    assert sum(1 for f in r.filas if f.cerradaApp) == 4  # RAD-10 ya tenía oportunidad 4: no se toca


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


# --- Carga: forma del parámetro y lectura del resultado ------------------------------------------------------------


def _fila_carga(**cambios: Any) -> FilaCarga:
    base: dict[str, Any] = {
        "vigencia": 2019,
        "hoja_excel": "CONTROL",
        "radicacion_ente": "RAD",
        "ente": "Ente ficticio",
        "orfeo_entrada": None,
        "fecha_recibo": date(2019, 3, 1),
        "organismo": "Organismo ficticio",
        "tipo_organismo": "Secretaría",
        "asunto": "Asunto ficticio",
        "termino_dias_habiles": 15,
        "fecha_maxima": None,
        "orfeo_respuesta": None,
        "fecha_respuesta": None,
        "respondio": "Sí",
        "tardia": "No",
        "oportunidad": "A tiempo",
        "retraso_dias_habiles": None,
        "dias_habiles_responder": 3,
        "estado_excel": None,
        "observaciones": None,
        "fila_excel": 7,
    }
    base.update(cambios)
    return FilaCarga(**base)


def test_el_parametro_de_cargar_historico_tiene_las_columnas_de_la_funcion() -> None:
    """Las 21 columnas de ``jsonb_to_recordset`` (``16_carga_excel.sql:71-75``) y las fechas como texto."""
    p = carga_como_json(Carga(vigencias=[2019], archivos=["a.xlsx"], corte="2019-12-31", filas=[_fila_carga()]))
    sql = (RAIZ_REPOSITORIO / "supabase" / "16_carga_excel.sql").read_text(encoding="utf-8")
    columnas_sql = sql.split("as x(", 1)[1].split(");", 1)[0]
    nombres_sql = {c.strip().split()[0] for c in columnas_sql.replace("\n", " ").split(",")}
    filas = p["filas"]
    assert isinstance(filas, list)
    assert set(filas[0]) == nombres_sql
    assert filas[0]["fecha_recibo"] == "2019-03-01"
    assert filas[0]["fecha_maxima"] is None
    assert set(p) == {"vigencias", "archivos", "corte", "filas"}


def test_el_resultado_de_la_base_se_lee_con_ceros_si_falta_algo() -> None:
    r = resultado_desde_json(
        {
            "registros": 3,
            "abiertos_nuevos": 1,
            "antes": {"A tiempo": 2},
            "despues": {"A tiempo": 3},
            "abiertos_retirados": 0,
            "abiertos_conservados_con_escalamiento": 0,
            "respuestas_app_sin_caso": 0,
        }
    )
    assert r.registros == 3
    assert r.abiertos_nuevos == 1
    assert r.antes == {"A tiempo": 2}
    vacio = resultado_desde_json({})
    assert vacio.registros == 0
    assert vacio.antes == {}
    assert vacio.despues == {}


# --- Ruta de carga, sin base ----------------------------------------------------------------------------------------


def _fila_json(**cambios: Any) -> dict[str, Any]:
    d = carga_como_json(Carga([2019], [], "", [_fila_carga()]))["filas"]
    assert isinstance(d, list)
    fila: dict[str, Any] = d[0]
    fila.update(cambios)
    return fila


def _cuerpo(**cambios: Any) -> dict[str, Any]:
    return {"vigencias": [2019], "archivos": ["control_2019.xlsx"], "corte": "2019-12-31", "filas": [_fila_json()]} | (
        cambios
    )


@pytest.fixture
def cliente_sin_base() -> tuple[TestClient, PerfilesSimulados]:
    perfiles = PerfilesSimulados()
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    return TestClient(app), perfiles


@pytest.mark.parametrize(
    "cuerpo",
    [
        _cuerpo(extra=1),
        _cuerpo(filas=[_fila_json(columna_inventada="x")]),
        _cuerpo(filas=[_fila_json(fecha_recibo="01/03/2019")]),
        _cuerpo(filas=[_fila_json(fecha_recibo=20190301)]),
        _cuerpo(filas=[_fila_json(fecha_maxima="2019-02-30")]),
        _cuerpo(filas=[_fila_json(vigencia="2019")]),
        _cuerpo(filas=[_fila_json(vigencia=2019.5)]),
        _cuerpo(filas=[_fila_json(termino_dias_habiles=2**31)]),
        _cuerpo(filas=[{k: v for k, v in _fila_json().items() if k != "organismo"}]),
        _cuerpo(filas=[_fila_json(asunto="x" * 20_001)]),
        _cuerpo(corte="2019-12-31T00:00"),
    ],
    ids=[
        "campo_extra",
        "columna_inventada",
        "fecha_dd_mm",
        "fecha_numero",
        "fecha_imposible",
        "vigencia_texto",
        "vigencia_decimal",
        "entero_fuera_de_int",
        "falta_organismo",
        "asunto_enorme",
        "corte_largo",
    ],
)
def test_un_cuerpo_mal_formado_se_rechaza_antes_de_tocar_la_base(
    cliente_sin_base: tuple[TestClient, PerfilesSimulados], cuerpo: dict[str, Any]
) -> None:
    cliente, perfiles = cliente_sin_base
    r = cliente.post(f"{API}/cargas", json=cuerpo, headers=cabecera(token_de(perfiles.agregar(Rol.ADMIN), "aal2")))
    assert r.status_code == 422, r.text


def test_un_cuerpo_valido_pasa_la_revision_y_sin_base_responde_503(
    cliente_sin_base: tuple[TestClient, PerfilesSimulados],
) -> None:
    cliente, perfiles = cliente_sin_base
    r = cliente.post(f"{API}/cargas", json=_cuerpo(), headers=cabecera(token_de(perfiles.agregar(Rol.ADMIN), "aal2")))
    assert r.status_code == 503, r.text


@pytest.mark.parametrize("rol", [Rol.ALCALDE, Rol.CONTROL_INTERNO, Rol.SECRETARIO, Rol.ENLACE])
def test_solo_el_admin_pasa_el_filtro_de_la_carga(
    cliente_sin_base: tuple[TestClient, PerfilesSimulados], rol: Rol
) -> None:
    cliente, perfiles = cliente_sin_base
    token = token_de(perfiles.agregar(rol, factor=rol in (Rol.ALCALDE, Rol.CONTROL_INTERNO)), "aal2")
    r = cliente.post(f"{API}/cargas", json=_cuerpo(), headers=cabecera(token))
    assert r.status_code == 403
    assert r.json()["codigo"] == "sin_permiso"


def test_la_segunda_carga_seguida_del_mismo_usuario_recibe_429(
    cliente_sin_base: tuple[TestClient, PerfilesSimulados],
) -> None:
    """El turno se toma ANTES de ir a la base: sin base, la primera responde 503 y la segunda ya es 429."""
    cliente, perfiles = cliente_sin_base
    h = cabecera(token_de(perfiles.agregar(Rol.ADMIN), "aal2"))
    assert cliente.post(f"{API}/cargas", json=_cuerpo(), headers=h).status_code == 503
    segunda = cliente.post(f"{API}/cargas", json=_cuerpo(), headers=h)
    assert segunda.status_code == 429
    assert segunda.json()["codigo"] == "demasiadas_solicitudes"
    assert int(segunda.headers["Retry-After"]) >= 1


def test_con_una_carga_en_curso_otra_cuenta_admin_recibe_429(
    cliente_sin_base: tuple[TestClient, PerfilesSimulados],
) -> None:
    """Validación del PR #109: la barrera «una carga a la vez» (``SIMULTANEAS_CARGA``) no tenía prueba propia; con el
    turno de otra cuenta ocupado, la segunda cuenta admin recibe 429 sin tocar la base."""
    import asyncio

    from control_entes.modules.historico.api import rutas as rutas_historico

    cliente, perfiles = cliente_sin_base
    limitador = cliente.app.state.limitadores.obtener(  # type: ignore[attr-defined]
        "historico.cargas", rutas_historico.INTERVALO_CARGA_S, rutas_historico.SIMULTANEAS_CARGA
    )
    turno = limitador.turno("otra-cuenta-admin")
    bucle = asyncio.new_event_loop()
    try:
        bucle.run_until_complete(turno.__aenter__())
        r = cliente.post(
            f"{API}/cargas", json=_cuerpo(), headers=cabecera(token_de(perfiles.agregar(Rol.ADMIN), "aal2"))
        )
        assert r.status_code == 429, r.text
        assert r.json()["detail"].startswith("Hay otra carga del Excel en curso")
    finally:
        bucle.run_until_complete(turno.__aexit__(None, None, None))
        bucle.close()
