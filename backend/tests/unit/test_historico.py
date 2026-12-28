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
    MARCA_DE_CIERRE,
    Carga,
    CierreApp,
    DatosApp,
    FilaCarga,
    FilaHistoricoBd,
    ListaJson,
    Parte,
    RequerimientoManual,
    ResultadoCarga,
    carga_como_json,
    completar_historico,
    desde_base_de_datos,
    huella_de_cierres,
    llave_radicado,
    radicado_comparable,
    radicados_con_cierres,
    radicados_en_json,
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


def test_conteo_rapido_igual_al_dia_por_dia_en_miles_de_rangos() -> None:
    """``contar_habiles`` (sin recorrer cada día; lo usan los estados «a hoy») da lo mismo que contar uno por uno."""
    largos = (0, 1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 30, 45, 61, 100, 200, 365, 366, 400, 800)
    distintos = []
    comparados = 0
    a = "2019-01-01"
    while a < "2031-01-01":
        for n in largos:
            b = dias_habiles.sumar_dias(a, n)
            comparados += 1
            if dias_habiles.contar_habiles(a, b) != dias_habiles.habiles_dia_por_dia(a, b):
                distintos.append((a, b))
        a = dias_habiles.sumar_dias(a, 5)
    assert comparados > 15000
    assert distintos == []


def test_conteo_rapido_casos_conocidos_y_fechas_que_no_son_dias() -> None:
    assert dias_habiles.contar_habiles("2026-11-30", "2026-12-31") == 21  # 8 y 25 de diciembre, festivos
    assert dias_habiles.contar_habiles("2027-03-21", "2027-03-28") == 2  # San José el 22, Jueves y Viernes Santo
    assert dias_habiles.contar_habiles("2026-12-28", "2026-12-01") == 0
    assert dias_habiles.contar_habiles("2026-12-01T10:00:00Z", "2026-12-04") == 3
    assert dias_habiles.contar_habiles("2026-02-27", "2026-02-30") is None
    assert dias_habiles.habiles_entre("2026-02-27", "2026-02-30") == dias_habiles.habiles_dia_por_dia(
        "2026-02-27", "2026-02-30"
    )


def _filas_bd() -> list[FilaHistoricoBd]:
    return [FilaHistoricoBd(**f) for f in DATOS["casos"]["filas_bd"]]


def _cierres() -> list[CierreApp]:
    return [CierreApp(**c) for c in DATOS["casos"]["cierres"]]


def _como_3_0(filas: list[Any]) -> list[dict[str, Any]]:
    """La 3.0 omite ``cerradaApp`` y ``regApp`` cuando son falsas (las filas del Excel no las traen, las de la app
    las traen siempre); el backend las manda siempre."""
    salida = []
    for f in filas:
        d = asdict(f)
        if not d["regApp"]:
            del d["regApp"]
            if not d["cerradaApp"]:
                del d["cerradaApp"]
        salida.append(d)
    return salida


HOY: str = DATOS["casos"]["hoy"]
SIN_APP = DatosApp(manuales=[], hoy=HOY)


def _manuales() -> list[RequerimientoManual]:
    return [RequerimientoManual(**m) for m in DATOS["casos"]["manuales"]]


def _app_para_la_base(filas: list[FilaHistoricoBd], app: DatosApp) -> DatosApp:
    """Lo que ``_datos_app`` del repositorio le agrega a ``DatosApp`` en la lectura armada en la base: los radicados del
    Excel que coinciden con alguno de la app y, por organismo, el nivel y el ``id`` (aquí, la posición) de su primera
    fila."""
    base = desde_base_de_datos(filas).filas
    de_la_app = {radicado_comparable(m.radicado) for m in app.manuales}
    en_excel = frozenset(
        k for r in base for k in (radicado_comparable(r.orfE), radicado_comparable(r.rad)) if k and k in de_la_app
    )
    vistos: dict[str, tuple[str, str, int]] = {}
    for r in base:
        vistos.setdefault(r.org, (r.org, r.niv, r.i))
    return DatosApp(app.manuales, app.hoy, en_excel, tuple(vistos.values()))


class _RepositorioEnMemoria:
    def __init__(self, filas: list[FilaHistoricoBd], cierres: list[CierreApp], app: DatosApp = SIN_APP) -> None:
        self.filas = filas
        self.cierres = cierres
        self.app = app
        self.cargas: list[Carga] = []

    async def leer(self) -> tuple[list[FilaHistoricoBd], list[CierreApp], DatosApp]:
        return self.filas, self.cierres, self.app

    async def leer_json(self, conocida: str | None) -> tuple[ListaJson | None, list[CierreApp], DatosApp, str]:
        lista = _como_la_base(self.filas, self.cierres)
        app = _app_para_la_base(self.filas, self.app)
        huella = hashlib.md5(f"{lista.texto}{lista.con_cierre}".encode(), usedforsecurity=False).hexdigest()
        etiqueta = f"{huella}-{huella_de_cierres(self.cierres, 'consulta', app)}"
        return (None if etiqueta == conocida else lista), self.cierres, app, etiqueta

    async def leer_json_parte(self, parte: Parte) -> tuple[ListaJson, list[CierreApp], DatosApp]:
        return _como_la_base(self.filas, self.cierres, parte), self.cierres, _app_para_la_base(self.filas, self.app)

    async def cargar(self, carga: Carga) -> ResultadoCarga:
        self.cargas.append(carga)
        return resultado_desde_json({"registros": len(carga.filas)})


def test_radicados_sin_cierres_igual_a_la_3_0() -> None:
    r = radicados_con_cierres(_filas_bd(), [])
    esperado = DATOS["casos"]["sin_cierres"]
    assert _como_3_0(r.filas) == esperado["filas"]
    assert r.corte == esperado["corte"]


def test_radicados_con_cierres_de_la_app_igual_a_la_3_0() -> None:
    """Cubre: cerrada a tiempo, tarde, sin fecha máxima, sin recibo, ya respondida (no se toca), cierre sin pareja."""
    r = radicados_con_cierres(_filas_bd(), _cierres())
    esperado = DATOS["casos"]["con_cierres"]
    assert _como_3_0(r.filas) == esperado["filas"]
    assert r.corte == esperado["corte"]
    assert sum(1 for f in r.filas if f.cerradaApp) == 4  # RAD-10 ya tenía oportunidad 4: no se toca


@pytest.mark.anyio
async def test_radicados_a_hoy_y_con_lo_registrado_en_la_app_igual_a_la_3_0() -> None:
    """Fallas 11 y 12: estados de los abiertos a la fecha de hoy y los registrados a mano unidos por radicado (sin
    repetir los que ya llegaron en el Excel), igual que ``completarHistorico`` de la 3.0."""
    r = await casos.radicados(_RepositorioEnMemoria(_filas_bd(), _cierres(), DatosApp(_manuales(), HOY)))
    esperado = DATOS["casos"]["completo"]
    assert _como_3_0(r.filas) == esperado["filas"]
    assert r.corte == esperado["corte"]
    assert r.hoy == esperado["hoy"] == HOY
    assert sum(1 for f in r.filas if f.regApp) == 5  # RAD-11 y RAD-9 ya estaban en el Excel: no se repiten
    assert r.filas[-1].opo == 3  # vence hoy: sigue «Pendiente en término»


@pytest.mark.anyio
async def test_sin_nada_de_la_app_los_abiertos_igual_quedan_a_hoy() -> None:
    r = await casos.radicados(_RepositorioEnMemoria(_filas_bd(), _cierres()))
    sin_radicado = next(f for f in r.filas if f.rad is None)  # abierta, vencida el 22-oct, sin cierre en la app
    assert (sin_radicado.opo, sin_radicado.ret) == (2, dias_habiles.habiles_entre("2026-10-22", HOY))
    assert r.hoy == HOY
    assert not any(f.regApp for f in r.filas)


@pytest.mark.anyio
async def test_la_lectura_armada_en_la_base_da_lo_mismo_con_lo_de_la_app() -> None:
    repo = _RepositorioEnMemoria(_filas_bd(), _cierres(), DatosApp(_manuales(), HOY))
    lectura = await casos.radicados_json(repo)
    assert lectura.cuerpo is not None
    obtenido = json.loads(lectura.cuerpo)
    esperado = await casos.radicados(repo)
    assert obtenido == {"filas": [asdict(f) for f in esperado.filas], "corte": esperado.corte, "hoy": HOY}


def test_la_etiqueta_cambia_con_la_fecha_de_hoy_y_con_lo_registrado_en_la_app() -> None:
    base = huella_de_cierres([], "consulta", SIN_APP)
    assert huella_de_cierres([], "consulta", DatosApp([], "2026-12-29")) != base
    assert huella_de_cierres([], "consulta", DatosApp(_manuales()[:1], HOY)) != base
    assert huella_de_cierres([], "consulta", DatosApp([], HOY, frozenset({"RAD-1"}))) != base
    assert huella_de_cierres([], "consulta", DatosApp([], HOY, organismos=(("A", "B", 1),))) != base
    assert huella_de_cierres([], "consulta", DatosApp([], HOY)) == base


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


# --- Rendimiento ×100: armado del JSON con las filas que llegan de la base (docs/backend/RENDIMIENTO_X100.md) ---------


def _bd(rad: str, oportunidad: str, **cambios: Any) -> FilaHistoricoBd:
    campos: dict[str, Any] = {
        "vigencia": 2026,
        "radicacion_ente": rad,
        "ente": "Ente «ficticio»",
        "orfeo_entrada": None,
        "fecha_recibo": "2026-10-01",
        "organismo": "Dep A",
        "tipo_organismo": "Secretaría",
        "asunto": 'PRUEBA "comillas" \\ y salto\n',
        "termino_dias_habiles": 15,
        "fecha_maxima": "2026-10-22",
        "orfeo_respuesta": None,
        "fecha_respuesta": None,
        "respondio": "No",
        "oportunidad": oportunidad,
        "retraso_dias_habiles": None,
        "dias_habiles_responder": None,
    }
    campos.update(cambios)
    return FilaHistoricoBd(**campos)


def _como_la_base(filas: list[FilaHistoricoBd], cierres: list[CierreApp], parte: Parte | None = None) -> ListaJson:
    """Lo que entrega ``_SQL_HISTORICO_JSON`` (o ``_SQL_HISTORICO_JSON_PARTE`` con una parte: las filas con
    ``i >= desde`` y de la vigencia, las primeras ``limite``), armado aquí con las reglas de ``aplicar_cierres``."""
    llaves = {c.hist_key for c in cierres}
    textos, con_cierre, de_cierre, recibos, respuestas = [], [], [], [], []
    todas = desde_base_de_datos(filas).filas
    if parte is not None:
        todas = [r for r in todas if r.i >= parte.desde and parte.vigencia in (None, r.v)][: parte.limite]
    del llaves  # la base marca TODAS las abiertas (pueden tener un cierre y su estado va a hoy), con o sin cierre
    for r in todas:
        fila = json.dumps(asdict(r), ensure_ascii=False, separators=(",", ":"))
        aplica = r.opo in (2, 3)
        textos.append(MARCA_DE_CIERRE if aplica else fila)
        if aplica:
            con_cierre.append(fila)
            de_cierre.append(llave_radicado(r))
        elif r.fresp:
            respuestas.append(r.fresp)
        if r.rec:
            recibos.append(r.rec)
    return ListaJson(
        ",".join(textos) if textos else None,
        con_cierre,
        de_cierre,
        max(recibos, default=None),
        max(respuestas, default=None),
        len(todas),
    )


@pytest.mark.parametrize("donde", ["inicio", "medio", "final", "todas", "ninguna"])
def test_x100_el_json_armado_es_igual_a_radicados_con_cierres(donde: str) -> None:
    filas = [
        _bd("A", "Sin respuesta (vencida)"),
        _bd("B", "A tiempo", fecha_respuesta="2026-10-05", respondio="Sí"),
        _bd("C", "Pendiente en término"),
        _bd("D", "Tardía", fecha_respuesta="2026-11-30", respondio="Sí", ente=None, tipo_organismo=None),
        _bd("E", "Sin respuesta (vencida)", fecha_recibo=None),
    ]
    elegidas = {"inicio": "A", "medio": "C", "final": "E", "todas": "ACE", "ninguna": ""}[donde]
    cierres = [
        CierreApp(f"2026||{rad}|Dep A", f"20260000003{n:02d}", "2026-12-0" + str(n + 1))
        for n, rad in enumerate(elegidas)
    ]
    cierres.append(CierreApp("2026||B|Dep A", "2026000000399", "2026-12-15"))  # «A tiempo»: no aplica
    esperado = completar_historico(radicados_con_cierres(filas, cierres), SIN_APP)
    obtenido = json.loads(radicados_en_json(_como_la_base(filas, cierres), cierres, SIN_APP))
    assert obtenido == {"filas": [asdict(r) for r in esperado.filas], "corte": esperado.corte, "hoy": HOY}


def test_x100_con_lo_registrado_en_la_app_el_json_armado_es_igual() -> None:
    filas, cierres = _filas_bd(), _cierres()
    app = DatosApp(_manuales(), HOY)
    esperado = completar_historico(radicados_con_cierres(filas, cierres), app)
    obtenido = json.loads(radicados_en_json(_como_la_base(filas, cierres), cierres, _app_para_la_base(filas, app)))
    assert obtenido == {"filas": [asdict(r) for r in esperado.filas], "corte": esperado.corte, "hoy": HOY}


def test_x100_una_parte_no_trae_lo_registrado_en_la_app() -> None:
    filas, cierres = _filas_bd(), _cierres()
    app = _app_para_la_base(filas, DatosApp(_manuales(), HOY))
    obtenido = json.loads(radicados_en_json(_como_la_base(filas, cierres), cierres, app, con_manuales=False))
    assert len(obtenido["filas"]) == len(filas)
    assert not any(f["regApp"] for f in obtenido["filas"])


def test_x100_sin_filas_el_json_armado_es_la_lista_vacia() -> None:
    vacio = radicados_en_json(ListaJson(None, [], [], None, None), [], SIN_APP)
    assert vacio == b'{"filas":[],"corte":"","hoy":"' + HOY.encode() + b'"}'


def test_x100_sin_filas_del_excel_pero_con_registrados_en_la_app() -> None:
    app = DatosApp(_manuales()[2:4], HOY)
    obtenido = json.loads(radicados_en_json(ListaJson(None, [], [], None, None), [], app))
    esperado = completar_historico(radicados_con_cierres([], []), app)
    assert obtenido == {"filas": [asdict(r) for r in esperado.filas], "corte": "", "hoy": HOY}
    assert [f["i"] for f in obtenido["filas"]] == [0, 1]


def test_x100_si_las_marcas_no_cuadran_con_las_filas_con_cierre_falla_en_vez_de_mezclar() -> None:
    lista = ListaJson("{}," + MARCA_DE_CIERRE, ["{}", "{}"], ["a", "b"], None, None)
    with pytest.raises(ValueError, match="no cuadra"):
        radicados_en_json(lista, [CierreApp("a", "1", "2026-01-01"), CierreApp("b", "2", "2026-01-02")], SIN_APP)


@pytest.mark.parametrize(
    ("texto", "esperado"),
    [
        ("2026ee\u00a0004812", "2026EE004812"),  # espacio duro: JavaScript lo quita
        ("\ufeff2026EE1", "2026EE1"),  # marca de orden de bytes: JavaScript la quita (\s de Python no)
        ("\x1c2026EE1", "\x1c2026EE1"),  # separador de archivo: JavaScript lo deja (\s de Python lo quitaba)
        ("\x852026EE1", "\x852026EE1"),  # NEL: JavaScript lo deja
        (" 2026 ee 1\t\n", "2026EE1"),
        (None, ""),
    ],
)
def test_radicado_comparable_quita_los_mismos_espacios_que_javascript(texto: str | None, esperado: str) -> None:
    """Validador del PR #265: ``radicadoComparable`` de la 3.0 usa ``/\\s+/g``; los resultados esperados son los de
    Node 24 (``'\\ufeff2026EE1'.replace(/\\s+/g, '')`` = ``'2026EE1'``; con ``'\\x1c'`` lo deja)."""
    assert radicado_comparable(texto) == esperado
