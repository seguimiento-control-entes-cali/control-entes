"""B-32 de punta a punta contra PostgreSQL de PRUEBA: histórico por la API, con la lista blanca de SQL ENCENDIDA.

RIESGO ALTO (``docs/backend/PLAN_CONSTRUCCION.md``, B-32): ``cargar_historico`` BORRA y reinserta las vigencias
(``supabase/16_carga_excel.sql:63``) y su control de rol se salta sin usuario (``16:49``). Aquí se demuestra que:

1. solo el Super administrador carga (el filtro del backend y, sin él, la propia base: el backend SIEMPRE fija el
   usuario, así que ``auth.uid()`` no es nulo y el control ``16:49`` se aplica);
2. una carga que falla (dato que la base rechaza, fila de otra vigencia, número fuera de rango) NO deja la vigencia
   borrada: todo va en una transacción y se deshace junto (ni histórico, ni ``historico_cargas``, ni requerimientos, ni
   auditoría cambian);
3. una carga buena reemplaza SOLO sus vigencias, siembra y retira casos abiertos como la función, y queda en
   ``historico_cargas`` y en la cadena de auditoría firmada por el usuario real.

Como la carga borra datos, cada prueba trabaja en su PROPIA copia de la base (``preparar_bd.copiar_plantilla_rls``),
nunca en la base compartida de la sesión.
"""

from __future__ import annotations

import asyncio
import functools
import json
import re
import time
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

import asyncpg
import httpx2
import pytest

from control_entes.core import limite_frecuencia
from control_entes.core.bd import crear_pool
from control_entes.core.sesion import Sesion
from control_entes.core.transacciones import CandadoDeAviso, TransaccionesDeUsuario
from control_entes.main import crear_app
from control_entes.modules.historico.api import rutas as rutas_historico
from control_entes.modules.historico.dominio.modelos import Carga, FilaCarga, carga_como_json
from control_entes.modules.historico.infraestructura.repositorio_bd import (
    MENSAJE_CARGA_EN_CURSO,
    RepositorioHistoricoBd,
)
from control_entes.shared import enmascarado
from control_entes.shared.errores import DatosRechazados
from tests.ayudas import VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba
from tests.integracion.preparar_bd import (
    BaseDePrueba,
    CopiaRls,
    PlantillaRls,
    borrar_base_rls,
    copiar_plantilla_rls,
    crear_plantilla_rls,
    verificar_cadena_como_admin,
)

pytestmark = pytest.mark.anyio

API = "/api/v1/historico"
VIG = 2019  # vigencia ficticia propia de estas pruebas
ABIERTO = "Sin respuesta (vencida)"


@pytest.fixture(scope="module")
def plantilla_historico(base: BaseDePrueba) -> Iterator[PlantillaRls]:
    p = crear_plantilla_rls(base)
    try:
        yield p
    finally:
        borrar_base_rls(p.url_admin_servidor, p.nombre)


@dataclass
class Entorno:
    cliente: httpx2.AsyncClient
    admin: asyncpg.Connection[asyncpg.Record]
    pool: asyncpg.Pool[asyncpg.Record]
    plantilla: PlantillaRls
    nombre_a: str
    nombre_b: str
    url_app: str = ""  # la de la copia de la base, como ce_app (AD-35: para abrir una segunda copia del backend)

    def h(self, clave: str) -> dict[str, str]:
        return cabecera(token_de(self.plantilla.cuentas[clave].id, "aal2"))

    def sesion(self, clave: str) -> Sesion:
        return Sesion(sub=self.plantilla.cuentas[clave].id, aal="aal2", vence=datetime.now(UTC) + timedelta(minutes=5))


@pytest.fixture
def copia(plantilla_historico: PlantillaRls) -> Iterator[CopiaRls]:
    """Cada prueba en su PROPIA copia: la carga confirma y borra datos."""
    c = copiar_plantilla_rls(plantilla_historico)
    try:
        yield c
    finally:
        borrar_base_rls(plantilla_historico.url_admin_servidor, c.nombre)


@pytest.fixture
async def entorno(
    plantilla_historico: PlantillaRls,
    copia: CopiaRls,
    sql_revisado_como_en_produccion: None,
    monkeypatch: pytest.MonkeyPatch,
) -> AsyncIterator[Entorno]:
    # Un intervalo mínimo para poder cargar varias veces en una prueba; el 429 se prueba aparte (tests/unit).
    monkeypatch.setattr(rutas_historico, "INTERVALO_CARGA_S", 0.001)
    # En Windows time.monotonic avanza de 15,6 en 15,6 ms (GetTickCount64): desde RS-1 una carga dura ~10 ms y dos
    # cargas seguidas pueden caer en el mismo «tic» (diferencia 0 < 0,001 s) y dar un 429 que no es lo que se prueba.
    # Solo en esta prueba el limitador usa un reloj de alta resolución; en producción el intervalo es de 30 s.
    monkeypatch.setattr(
        limite_frecuencia,
        "LimitadorFrecuencia",
        functools.partial(limite_frecuencia.LimitadorFrecuencia, reloj=time.perf_counter),
    )
    admin = await asyncpg.connect(copia.url_admin)
    pool = await crear_pool(copia.url_app, min_size=1, max_size=2)
    try:
        app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), pool=pool)
        deps = plantilla_historico.dependencias
        nombre_a = str(await admin.fetchval("select nombre from public.dependencias where id = $1", deps["A"]))
        nombre_b = str(await admin.fetchval("select nombre from public.dependencias where id = $1", deps["B"]))
        async with httpx2.AsyncClient(
            transport=httpx2.ASGITransport(app=app), base_url="http://backend.prueba"
        ) as cliente:
            yield Entorno(cliente, admin, pool, plantilla_historico, nombre_a, nombre_b, copia.url_app)
    finally:
        await pool.close()
        await admin.close()


def _fila(organismo: str, rad: str, **cambios: Any) -> dict[str, Any]:
    fila: dict[str, Any] = {
        "vigencia": VIG,
        "hoja_excel": "CONTROL",
        "radicacion_ente": rad,
        "ente": "Ente ficticio B-32",
        "orfeo_entrada": None,
        "fecha_recibo": "2019-03-01",
        "organismo": organismo,
        "tipo_organismo": "Secretaría",
        "asunto": "PRUEBA · histórico B-32",
        "termino_dias_habiles": 15,
        "fecha_maxima": "2019-03-22",
        "orfeo_respuesta": None,
        "fecha_respuesta": "2019-03-05",
        "respondio": "Sí",
        "tardia": "No",
        "oportunidad": "A tiempo",
        "retraso_dias_habiles": None,
        "dias_habiles_responder": 2,
        "estado_excel": None,
        "observaciones": None,
        "fila_excel": 2,
    }
    fila.update(cambios)
    return fila


def _carga(filas: list[dict[str, Any]], vigencias: list[int] | None = None) -> dict[str, Any]:
    return {
        "vigencias": [VIG] if vigencias is None else vigencias,
        "archivos": ["control_2019.xlsx"],
        "corte": "2019-12-31",
        "filas": filas,
    }


async def _foto(admin: asyncpg.Connection[asyncpg.Record]) -> dict[str, Any]:
    """Todo lo que una carga puede cambiar (para comprobar que una carga fallida no cambió NADA)."""
    return {
        "historico": [
            tuple(f)
            for f in await admin.fetch(
                "select id, vigencia, organismo, radicacion_ente, oportunidad from public.historico_requerimientos"
                " order by id"
            )
        ],
        "cargas": int(await admin.fetchval("select count(*) from public.historico_cargas")),
        "requerimientos": [
            tuple(f) for f in await admin.fetch("select id, hist_key, estado from public.requerimientos order by id")
        ],
        "entes": int(await admin.fetchval("select count(*) from public.entes")),
        "auditoria": int(await admin.fetchval("select coalesce(max(id), 0) from public.audit_log")),
    }


# --- Carga buena ----------


async def test_el_admin_carga_una_vigencia_siembra_retira_y_todo_queda_registrado(entorno: Entorno) -> None:
    e = entorno
    otras = await e.admin.fetch("select id from public.historico_requerimientos where vigencia <> $1 order by id", VIG)
    filas = [
        _fila(e.nombre_a, "R-1"),
        _fila(e.nombre_a, "R-2", oportunidad="Tardía", tardia="Sí"),
        _fila(
            e.nombre_b, "R-3", oportunidad=ABIERTO, respondio="No", fecha_respuesta=None, dias_habiles_responder=None
        ),
    ]
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
    assert r.status_code == 200, r.text
    assert r.json() == {
        "registros": 3,
        "abiertos_nuevos": 1,
        "abiertos_retirados": 0,
        "abiertos_conservados_con_escalamiento": 0,
        "respuestas_app_sin_caso": 0,
        "antes": {},
        "despues": {"A tiempo": 1, "Tardía": 1, ABIERTO: 1},
    }
    cargadas = await e.admin.fetch(
        "select radicacion_ente, organismo, oportunidad, fecha_recibo from public.historico_requerimientos"
        " where vigencia = $1 order by id",
        VIG,
    )
    assert [(f[0], f[1], f[2]) for f in cargadas] == [
        ("R-1", e.nombre_a, "A tiempo"),
        ("R-2", e.nombre_a, "Tardía"),
        ("R-3", e.nombre_b, ABIERTO),
    ]
    assert cargadas[0]["fecha_recibo"] == date(2019, 3, 1)
    # las otras vigencias siguen intactas
    assert (
        await e.admin.fetch("select id from public.historico_requerimientos where vigencia <> $1 order by id", VIG)
        == otras
    )
    # el caso abierto pasó al módulo operativo (sembrar_desde_historico, 12:51-71)
    hist_key = f"{VIG}||R-3|{e.nombre_b}"
    sembrado = await e.admin.fetchrow(
        "select id, estado, dependencia_id from public.requerimientos where hist_key = $1", hist_key
    )
    assert sembrado is not None
    assert (sembrado["estado"], sembrado["dependencia_id"]) == ("abierto", e.plantilla.dependencias["B"])
    # historico_cargas con el correo del usuario real (16:38, 16:122-124) y su evento firmado por él
    carga = await e.admin.fetchrow(
        "select id, usuario, vigencias, registros, archivos, corte from public.historico_cargas"
        " order by id desc limit 1"
    )
    assert carga is not None
    assert (carga["usuario"], carga["vigencias"], carga["registros"], carga["archivos"], carga["corte"]) == (
        "admin.ficticio@ficticio.test",
        [VIG],
        3,
        ["control_2019.xlsx"],
        date(2019, 12, 31),
    )
    admin_id = e.plantilla.cuentas["admin"].id
    eventos = await e.admin.fetch(
        "select tabla, accion, usuario from public.audit_log where tabla in ('historico_cargas', 'requerimientos')"
        " order by id desc limit 2"
    )
    assert {(f["tabla"], f["accion"], f["usuario"]) for f in eventos} == {
        ("historico_cargas", "INSERT", admin_id),
        ("requerimientos", "INSERT", admin_id),
    }
    assert (await verificar_cadena_como_admin(e.admin, admin_id))["ok"] is True

    # Segunda carga de la misma vigencia: el caso ya viene respondido → sale de pendientes (16:80-94)
    filas[2] = _fila(e.nombre_b, "R-3")
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
    assert r.status_code == 200, r.text
    assert (r.json()["abiertos_retirados"], r.json()["antes"], r.json()["despues"]) == (
        1,
        {"A tiempo": 1, "Tardía": 1, ABIERTO: 1},
        {"A tiempo": 2, "Tardía": 1},
    )
    assert await e.admin.fetchval("select count(*) from public.requerimientos where hist_key = $1", hist_key) == 0
    assert await e.admin.fetchval("select count(*) from public.historico_requerimientos where vigencia = $1", VIG) == 3
    assert (await verificar_cadena_como_admin(e.admin, admin_id))["ok"] is True


async def test_script64_la_carga_no_siembra_otra_vez_un_radicado_registrado_en_la_app(entorno: Entorno) -> None:
    """Script 64 (hallazgo del validador del PR #265): 2026EE00000101 está registrado a mano en la app
    (preparar_bd.py, requerimientos sin hist_key). Si el Excel lo trae abierto (con espacios y en minúscula),
    la carga NO siembra otra fila; el otro abierto sí entra."""
    e = entorno
    abierto = {"oportunidad": ABIERTO, "respondio": "No", "fecha_respuesta": None, "dias_habiles_responder": None}
    filas = [_fila(e.nombre_a, "2026 ee00000101", **abierto), _fila(e.nombre_b, "R-64", **abierto)]
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
    assert r.status_code == 200, r.text
    assert r.json()["abiertos_nuevos"] == 1
    sembrados = await e.admin.fetch(
        "select hist_key from public.requerimientos where hist_key is not null order by hist_key"
    )
    assert [f["hist_key"] for f in sembrados] == [f"{VIG}||R-64|{e.nombre_b}"]
    assert await e.admin.fetchval("select count(*) from public.requerimientos where radicado = '2026EE00000101'") == 1


# --- Carga fallida: nada cambia ----------


@pytest.mark.parametrize(
    ("cambiar", "mensaje"),
    [
        (lambda f: f.__setitem__("respondio", "Quizás"), "«Respondió» debe ser «Sí», «No» o «No aplica»."),
        (lambda f: f.__setitem__("oportunidad", "Inventada"), "La oportunidad de un registro no es uno de los valores"),
        (
            lambda f: f.__setitem__("vigencia", VIG + 1),
            "Hay 1 registros de una vigencia distinta a la que se está cargando",
        ),
    ],
    ids=["check_respondio", "check_oportunidad", "vigencia_ajena"],
)
async def test_una_carga_que_falla_no_deja_la_vigencia_borrada(entorno: Entorno, cambiar: Any, mensaje: str) -> None:
    e = entorno
    buena = [_fila(e.nombre_a, "R-1"), _fila(e.nombre_b, "R-2", oportunidad=ABIERTO, respondio="No")]
    assert (await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(buena))).status_code == 200
    antes = await _foto(e.admin)
    assert sum(1 for f in antes["historico"] if f[1] == VIG) == 2

    # La fila mala va AL FINAL: el borrado (16:63) ya ocurrió cuando la inserción falla; la transacción lo deshace.
    mala = _fila(e.nombre_a, "R-9")
    cambiar(mala)
    nuevas = [_fila(e.nombre_a, "N-1"), _fila(e.nombre_a, "N-2"), mala]
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(nuevas))
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos"), r.text
    assert r.json()["detail"].startswith(mensaje)
    assert await _foto(e.admin) == antes


async def test_un_numero_fuera_de_rango_en_la_base_tambien_se_deshace_todo(entorno: Entorno) -> None:
    """``DataError`` (``int`` de PostgreSQL desbordado dentro de ``jsonb_to_recordset``) llamando al repositorio
    directamente (la ruta lo rechaza antes, ``tests/unit/test_historico.py``)."""
    e = entorno
    assert (
        await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga([_fila(e.nombre_a, "R-1")]))
    ).status_code == 200
    antes = await _foto(e.admin)
    repo = RepositorioHistoricoBd(TransaccionesDeUsuario(e.pool, e.sesion("admin")))
    fila = _fila(e.nombre_a, "R-X", termino_dias_habiles=2**40)
    for clave in ("fecha_recibo", "fecha_maxima", "fecha_respuesta"):
        fila[clave] = date.fromisoformat(fila[clave]) if fila[clave] else None
    with pytest.raises(DatosRechazados, match="Los datos no cumplen las reglas de la base de datos"):
        await repo.cargar(Carga(vigencias=[VIG], archivos=[], corte="", filas=[FilaCarga(**fila)]))
    assert await _foto(e.admin) == antes


# --- Quién carga ----------


@pytest.mark.parametrize("clave", ["alcalde", "ci", "secA", "enlA"])
async def test_solo_el_admin_carga_por_la_api(entorno: Entorno, clave: str) -> None:
    e = entorno
    antes = await _foto(e.admin)
    r = await e.cliente.post(f"{API}/cargas", headers=e.h(clave), json=_carga([_fila(e.nombre_a, "R-1")]))
    assert (r.status_code, r.json()["codigo"]) == (403, "sin_permiso")
    assert await _foto(e.admin) == antes


@pytest.mark.parametrize("clave", ["alcalde", "ci", "secA", "enlA"])
async def test_sin_el_filtro_del_backend_la_base_niega_porque_el_usuario_siempre_va_fijado(
    entorno: Entorno, clave: str
) -> None:
    """El riesgo de ``16:49`` (sin usuario la función no revisa el rol) NO se da por el backend: el repositorio,
    llamado sin la ruta, actúa como el usuario y la función lo rechaza con su mensaje (``16:50``)."""
    e = entorno
    antes = await _foto(e.admin)
    repo = RepositorioHistoricoBd(TransaccionesDeUsuario(e.pool, e.sesion(clave)))
    fila = FilaCarga(
        vigencia=VIG,
        hoja_excel="CONTROL",
        radicacion_ente="R-1",
        ente=None,
        orfeo_entrada=None,
        fecha_recibo=None,
        organismo=e.nombre_a,
        tipo_organismo="",
        asunto=None,
        termino_dias_habiles=None,
        fecha_maxima=None,
        orfeo_respuesta=None,
        fecha_respuesta=None,
        respondio="Sí",
        tardia="No",
        oportunidad="A tiempo",
        retraso_dias_habiles=None,
        dias_habiles_responder=None,
        estado_excel=None,
        observaciones=None,
        fila_excel=1,
    )
    with pytest.raises(DatosRechazados, match=r"^Solo el Super administrador puede cargar el Excel de control$"):
        await repo.cargar(Carga(vigencias=[VIG], archivos=[], corte="", filas=[fila]))
    assert await _foto(e.admin) == antes


async def test_la_base_vacia_de_vigencias_o_de_filas_responde_su_mensaje(entorno: Entorno) -> None:
    e = entorno
    antes = await _foto(e.admin)
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga([], vigencias=[]))
    assert (r.status_code, r.json()["detail"]) == (422, "No se indicó la vigencia a cargar")
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga([]))
    assert (r.status_code, r.json()["detail"]) == (422, "El archivo no trae registros")
    assert await _foto(e.admin) == antes


# --- Lectura ----------


async def test_radicados_con_los_cierres_de_la_app_y_recortados_por_dependencia(entorno: Entorno) -> None:
    """Fechas iguales a los casos RAD-1 y RAD-2 de ``tests/unit/paridad_historico.json`` (calculados por la 3.0):
    cerrado a tiempo → oportunidad 0 y 12 días hábiles; cerrado tarde → oportunidad 1, 9 de retraso y 23 días."""
    e = entorno
    abierto = {
        "vigencia": 2026,
        "fecha_recibo": "2026-10-01",
        "fecha_maxima": "2026-10-22",
        "oportunidad": ABIERTO,
        "respondio": "No",
        "fecha_respuesta": None,
        "dias_habiles_responder": None,
    }
    filas = [
        _fila(e.nombre_a, "C-1", **abierto),
        _fila(e.nombre_a, "C-2", **{**abierto, "oportunidad": "Pendiente en término"}),
        _fila(e.nombre_b, "C-3", **abierto),
        # Validación del PR #109: C-4 queda ABIERTO en la app (sembrado y sin cerrar): no es un cierre (index.ts:550).
        _fila(e.nombre_a, "C-4", **abierto),
    ]
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas, vigencias=[2026]))
    assert r.status_code == 200, r.text
    ente = await e.admin.fetchval("select min(id) from public.entes")
    for rad, orfeo, cierre, dep in (
        ("C-1", "2026000000101", date(2026, 10, 20), "A"),
        ("C-2", "2026000000102", date(2026, 11, 5), "A"),
        ("C-3", "2026000000103", date(2026, 10, 20), "B"),
    ):
        organismo = e.nombre_a if dep == "A" else e.nombre_b
        await e.admin.execute(  # como el SQL Editor (sin usuario): cerrado directamente, solo para la prueba
            "update public.requerimientos set estado = 'cerrado', orfeo_salida = $2, fecha_cierre = $3"
            " where hist_key = $1",
            f"2026||{rad}|{organismo}",
            orfeo,
            cierre,
        )
    assert ente is not None
    filas_bd = await e.admin.fetch(
        "select vigencia, radicacion_ente, organismo from public.historico_requerimientos order by id"
    )

    for clave in ("admin", "alcalde", "ci"):
        r = await e.cliente.get(f"{API}/radicados", headers=e.h(clave))
        assert r.status_code == 200, r.text
        cuerpo = r.json()
        # Las del Excel, en su orden; al final, lo registrado a mano en la app (fallas 11 y 12: regApp)
        del_excel = [f for f in cuerpo["filas"] if not f["regApp"]]
        assert [(f["v"], f["rad"], f["org"]) for f in del_excel] == [tuple(f) for f in filas_bd]
        assert [f["i"] for f in cuerpo["filas"]] == list(range(len(cuerpo["filas"])))
        assert cuerpo["filas"][: len(filas_bd)] == del_excel
        manuales = await e.admin.fetch(
            "select radicado from public.requerimientos where hist_key is null order by radicado"
        )
        assert [f["orfE"] for f in cuerpo["filas"] if f["regApp"]] == [m["radicado"] for m in manuales]
        assert cuerpo["hoy"] == str(await e.admin.fetchval("select public.hoy_colombia()"))
        por_rad = {f["rad"]: f for f in cuerpo["filas"]}
        assert {k: por_rad["C-1"][k] for k in ("opo", "resp", "fresp", "orfR", "ret", "tiem", "cerradaApp")} == {
            "opo": 0,
            "resp": 1,
            "fresp": "2026-10-20",
            "orfR": "2026000000101",
            "ret": None,
            "tiem": 12,
            "cerradaApp": True,
        }
        assert {k: por_rad["C-2"][k] for k in ("opo", "ret", "tiem", "cerradaApp")} == {
            "opo": 1,
            "ret": 9,
            "tiem": 23,
            "cerradaApp": True,
        }
        assert por_rad["C-3"]["cerradaApp"] is True
        assert {k: por_rad["C-4"][k] for k in ("opo", "resp", "fresp", "cerradaApp")} == {
            "opo": 2,
            "resp": 0,
            "fresp": None,
            "cerradaApp": False,
        }
        assert cuerpo["corte"] == "2026-11-05"

    for clave in ("secA", "enlA"):
        cuerpo = (await e.cliente.get(f"{API}/radicados", headers=e.h(clave))).json()
        assert {f["org"] for f in cuerpo["filas"]} == {e.nombre_a}
        assert {f["rad"] for f in cuerpo["filas"]} >= {"C-1", "C-2"}
        assert "C-3" not in {f["rad"] for f in cuerpo["filas"]}
    cuerpo_b = (await e.cliente.get(f"{API}/radicados", headers=e.h("secB"))).json()
    assert {f["org"] for f in cuerpo_b["filas"]} == {e.nombre_b}
    assert next(f for f in cuerpo_b["filas"] if f["rad"] == "C-3")["cerradaApp"] is True


async def test_una_carga_grande_de_4000_registros_cabe_en_el_tiempo_maximo(entorno: Entorno) -> None:
    """Los 3 Excel reales suman 3568 registros (CLAUDE.md). Con 4000 ficticios la carga debe terminar dentro del
    ``statement_timeout`` por defecto del backend (8 s, ``core/contexto_bd.py``) en el PostgreSQL local."""
    e = entorno
    filas = [_fila(e.nombre_a if n % 2 else e.nombre_b, f"G-{n}", fila_excel=n) for n in range(4000)]
    inicio = time.perf_counter()
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
    duracion = time.perf_counter() - inicio
    assert r.status_code == 200, r.text
    assert r.json()["registros"] == 4000
    assert duracion < 8, f"la carga de 4000 registros tardó {duracion:.1f} s"
    lectura = await e.cliente.get(f"{API}/radicados", headers=e.h("admin"))
    assert sum(1 for f in lectura.json()["filas"] if f["v"] == VIG) == 4000


# --- AD-35 (O1 de DISENO_BACKEND §17; §24): candado de la carga entre copias del backend ----------


@asynccontextmanager
async def _otra_copia(e: Entorno) -> AsyncIterator[httpx2.AsyncClient]:
    """Una SEGUNDA copia del backend: su propia aplicación, su propio pool y su propio límite de frecuencia (por copia),
    sobre la MISMA base. Así se simulan dos réplicas o ``--workers`` > 1."""
    pool_b = await crear_pool(e.url_app, min_size=1, max_size=2)
    try:
        app_b = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), pool=pool_b)
        async with httpx2.AsyncClient(
            transport=httpx2.ASGITransport(app=app_b), base_url="http://copia-b.prueba"
        ) as cliente_b:
            yield cliente_b
    finally:
        await pool_b.close()


async def _filas_de_vig(e: Entorno) -> int:
    return int(await e.admin.fetchval("select count(*) from public.historico_requerimientos where vigencia = $1", VIG))


async def test_ad35_authenticated_puede_tomar_el_candado_de_aviso_de_la_carga(entorno: Entorno) -> None:
    """La transacción del backend toma el candado YA como ``authenticated`` (rol de trabajo): la función de sistema se
    ejecuta por PUBLIC en PostgreSQL 17 y la llave es la fija de ``CandadoDeAviso.CARGA_HISTORICO`` (7270, 1)."""
    e = entorno
    assert CandadoDeAviso.CARGA_HISTORICO.value == (7270, 1)
    transacciones = TransaccionesDeUsuario(e.pool, e.sesion("admin"))
    async with transacciones.abrir(candado=CandadoDeAviso.CARGA_HISTORICO) as bd:
        fila = await bd.fetchrow("select current_user::text as usuario")
        assert fila is not None
        assert fila["usuario"] == "authenticated"
        candados = await e.admin.fetch(
            "select classid, objid, objsubid, granted from pg_catalog.pg_locks"
            " where locktype = 'advisory' and classid = 7270 and objid = 1"
        )
        assert [tuple(c) for c in candados] == [(7270, 1, 2, True)]
    # PostgreSQL lo suelta al confirmar
    assert (
        await e.admin.fetchval(
            "select count(*) from pg_catalog.pg_locks where locktype = 'advisory' and classid = 7270 and objid = 1"
        )
        == 0
    )


async def test_ad35_con_la_carga_en_curso_en_otra_copia_responde_409_y_no_deja_dos_tandas(entorno: Entorno) -> None:
    """Copia A: transacción de carga ABIERTA (con su candado, como la ruta). Copia B: carga por su API a la vez → 409
    inmediato, sin borrar ni insertar nada. Al confirmar A queda UNA sola tanda (antes de AD-35 quedaban dos)."""
    e = entorno
    antes = await _foto(e.admin)
    filas = [_fila(e.nombre_a, f"C-{n}", fila_excel=n) for n in range(5)]
    parametro = json.dumps(
        carga_como_json(
            Carga(
                vigencias=[VIG],
                archivos=["control_2019.xlsx"],
                corte="2019-12-31",
                filas=[FilaCarga(**rutas_historico.FilaHistoricoEntrada(**f).model_dump()) for f in filas],
            )
        ),
        ensure_ascii=False,
    )
    transacciones_a = TransaccionesDeUsuario(e.pool, e.sesion("admin"))
    async with _otra_copia(e) as copia_b:
        async with transacciones_a.abrir(candado=CandadoDeAviso.CARGA_HISTORICO) as bd_a:
            await bd_a.fetchval("select public.cargar_historico($1::jsonb)::text as resultado", parametro)
            inicio = time.monotonic()
            r = await copia_b.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
            assert time.monotonic() - inicio < 5  # no se queda esperando: responde en seguida
            assert r.status_code == 409, r.text
            assert r.headers["content-type"].startswith("application/problem+json")
            assert (r.json()["codigo"], r.json()["detail"]) == ("conflicto", MENSAJE_CARGA_EN_CURSO)
            assert await _foto(e.admin) == antes  # la copia B no tocó nada (A todavía no confirma)
        # A confirmó: una sola tanda
        assert await _filas_de_vig(e) == 5
        assert int(await e.admin.fetchval("select count(*) from public.historico_cargas")) == antes["cargas"] + 1
        # y ahora la copia B sí puede cargar (el candado se soltó), reemplazando, no sumando
        r = await copia_b.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
        assert r.status_code == 200, r.text
    assert await _filas_de_vig(e) == 5


async def test_ad35_dos_copias_cargan_a_la_vez_y_queda_una_sola_tanda(entorno: Entorno) -> None:
    """Dos cargas de la misma vigencia lanzadas a la vez por dos copias (sin preparar el orden). Pase lo que pase con el
    reparto (una espera su turno en el pool de la base o choca con el candado), al final hay UNA tanda: 1500 filas, no
    3000 (O1 de §17 lo medía con dos sesiones: borrar+insertar en paralelo dejaba las dos)."""
    e = entorno
    filas = [_fila(e.nombre_a if n % 2 else e.nombre_b, f"P-{n}", fila_excel=n) for n in range(1500)]
    cargas_antes = int(await e.admin.fetchval("select count(*) from public.historico_cargas"))
    async with _otra_copia(e) as copia_b:
        respuestas = await asyncio.gather(
            e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas)),
            copia_b.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas)),
        )
    estados = sorted(r.status_code for r in respuestas)
    assert estados in ([200, 200], [200, 409]), [r.text[:200] for r in respuestas]
    assert await _filas_de_vig(e) == 1500
    cargas = int(await e.admin.fetchval("select count(*) from public.historico_cargas")) - cargas_antes
    assert cargas == estados.count(200)


# --- AD-35, pruebas del validador del PR #140 (VALIDACION_PR_140.md) ----------


async def _candados_de_la_carga(e: Entorno) -> int:
    return int(
        await e.admin.fetchval(
            "select count(*) from pg_catalog.pg_locks where locktype = 'advisory' and classid = 7270 and objid = 1"
        )
    )


async def test_ad35_validador_una_carga_que_falla_a_la_mitad_suelta_el_candado(entorno: Entorno) -> None:
    """La carga toma el candado, BORRA la vigencia (16:63) y falla en la última fila (422): la transacción se deshace,
    el candado se suelta con ella y la conexión vuelve al pool sin candado. La carga siguiente (en la misma copia y en
    otra) entra: 200, no 409."""
    e = entorno
    buena = [_fila(e.nombre_a, "R-1")]
    mala = _fila(e.nombre_a, "R-9", respondio="Quizás")
    for _ in range(3):  # pool de 2 conexiones: las dos pasan al menos una vez por una carga fallida
        r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga([*buena, mala]))
        assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos"), r.text
        assert await _candados_de_la_carga(e) == 0
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(buena))
    assert r.status_code == 200, r.text
    async with _otra_copia(e) as copia_b:
        r = await copia_b.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(buena))
        assert r.status_code == 200, r.text
    assert await _filas_de_vig(e) == 1
    assert await _candados_de_la_carga(e) == 0


async def test_ad35_validador_la_llave_de_dos_enteros_no_choca_con_la_de_un_entero(entorno: Entorno) -> None:
    """Otra sesión con el candado de UN entero cuyo valor tiene la misma mitad alta y baja (7270 << 32 | 1) NO bloquea
    la carga; la misma sesión con la llave de DOS enteros (7270, 1) sí (409)."""
    e = entorno
    filas = [_fila(e.nombre_a, "K-1")]
    otra = await asyncpg.connect(e.url_app)
    try:
        async with otra.transaction():
            assert await otra.fetchval("select pg_catalog.pg_try_advisory_xact_lock($1::int8)", (7270 << 32) | 1)
            r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
            assert r.status_code == 200, r.text
        async with otra.transaction():
            assert await otra.fetchval("select pg_catalog.pg_try_advisory_xact_lock(7270, 1)")
            r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
            assert (r.status_code, r.json()["detail"]) == (409, MENSAJE_CARGA_EN_CURSO), r.text
        r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
        assert r.status_code == 200, r.text
    finally:
        await otra.close()


async def test_ad35_validador_dos_cargas_reales_por_la_api_la_segunda_recibe_409_al_instante(entorno: Entorno) -> None:
    """Copia A: una carga GRANDE por la API (no una transacción preparada a mano). Cuando su candado ya aparece en
    pg_locks, la copia B carga lo mismo: 409 inmediato. Al terminar, A responde 200 y queda una sola tanda."""
    e = entorno
    filas = [_fila(e.nombre_a if n % 2 else e.nombre_b, f"G-{n}", fila_excel=n) for n in range(4000)]
    async with _otra_copia(e) as copia_b:
        tarea_a = asyncio.create_task(e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas)))
        limite = time.monotonic() + 20
        while await _candados_de_la_carga(e) == 0:
            assert not tarea_a.done(), "la carga A terminó antes de ver su candado (no hubo simultaneidad)"
            assert time.monotonic() < limite
            await asyncio.sleep(0.005)
        inicio = time.monotonic()
        r_b = await copia_b.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas))
        espera_b = time.monotonic() - inicio
        r_a = await tarea_a
    assert (r_b.status_code, r_b.json()["detail"]) == (409, MENSAJE_CARGA_EN_CURSO), r_b.text
    assert espera_b < 2, f"la copia B esperó {espera_b:.2f} s"
    assert r_a.status_code == 200, r_a.text
    assert await _filas_de_vig(e) == 4000
    assert await _candados_de_la_carga(e) == 0


# --- Script 58 (AD-35 para la 3.0): cargar_historico toma el MISMO candado al empezar ----------


async def test_script58_la_carga_directa_como_la_3_0_respeta_el_candado_de_otra_sesion(entorno: Entorno) -> None:
    """La 3.0 llama a ``cargar_historico`` directamente (PostgREST), sin pasar por el backend. Con el 58, si OTRA sesión
    tiene el candado (7270, 1) (una carga por el backend o por otro navegador), la llamada directa falla AL INSTANTE con
    el mismo mensaje del 409 y sin tocar nada. Al soltarse el candado, la misma llamada carga. PostgreSQL real, dos
    sesiones (PGlite tiene una sola: ``tests/candado-historico-58.test.mjs`` prueba el resto)."""
    e = entorno
    antes = await _foto(e.admin)
    filas = [_fila(e.nombre_a, f"D-{n}", fila_excel=n) for n in range(3)]
    parametro = json.dumps(
        carga_como_json(
            Carga(
                vigencias=[VIG],
                archivos=["control_2019.xlsx"],
                corte="2019-12-31",
                filas=[FilaCarga(**rutas_historico.FilaHistoricoEntrada(**f).model_dump()) for f in filas],
            )
        ),
        ensure_ascii=False,
    )
    otra = await asyncpg.connect(e.url_app)
    try:
        async with otra.transaction():
            assert await otra.fetchval("select pg_catalog.pg_try_advisory_xact_lock(7270, 1)")
            inicio = time.monotonic()
            with pytest.raises(asyncpg.PostgresError, match=f"^{re.escape(MENSAJE_CARGA_EN_CURSO)}$"):
                async with TransaccionesDeUsuario(e.pool, e.sesion("admin")).abrir() as bd:  # SIN candado, como la 3.0
                    await bd.fetchval("select public.cargar_historico($1::jsonb)::text as resultado", parametro)
            assert time.monotonic() - inicio < 5  # no se queda esperando
            assert await _foto(e.admin) == antes  # no borró ni insertó nada
        async with TransaccionesDeUsuario(e.pool, e.sesion("admin")).abrir() as bd:
            await bd.fetchval("select public.cargar_historico($1::jsonb)::text as resultado", parametro)
    finally:
        await otra.close()
    assert await _filas_de_vig(e) == 3
    assert await _candados_de_la_carga(e) == 0


# --- Rendimiento ×100 (docs/backend/RENDIMIENTO_X100.md): la lista armada en la base es IGUAL a la de Python ----------


async def _cargar_casos_borde(e: Entorno) -> None:
    """Filas con todo lo que ``desde_base_de_datos`` transforma (nulos, vacíos, cada oportunidad, «Respondió» nulo,
    textos con comillas, barras, saltos de línea, tildes y emoji) y cierres de la app que aplican y que no aplican,
    intercalados (para que la base parta la lista en varios tramos)."""
    abierto = {
        "vigencia": 2026,
        "fecha_recibo": "2026-10-01",
        "fecha_maxima": "2026-10-22",
        "oportunidad": ABIERTO,
        "respondio": "No",
        "fecha_respuesta": None,
        "dias_habiles_responder": None,
    }
    raro = 'PRUEBA «comillas» "dobles" \\ barra\nsalto\ttab é ñ — 😀 cel 3001234567 cédula 1.234.567'
    filas = [
        _fila(e.nombre_a, "X-1", vigencia=2026, asunto=raro),
        _fila(e.nombre_a, "X-2", **abierto),  # cierre que aplica (sin respuesta)
        _fila(e.nombre_b, "X-3", vigencia=2026, oportunidad="Tardía", tardia="Sí", retraso_dias_habiles=4),
        _fila(e.nombre_a, "X-4", **{**abierto, "oportunidad": "Pendiente en término"}),  # cierre que aplica
        _fila(e.nombre_a, "X-5", vigencia=2026, oportunidad="No requiere respuesta", respondio="No aplica"),
        _fila(e.nombre_b, "X-6", **abierto),  # cierre que aplica (dependencia B)
        _fila(e.nombre_a, "X-7", vigencia=2026, oportunidad="Respondida (sin fecha para medir)", asunto=None),
        _fila(e.nombre_a, "X-8", **abierto),  # queda abierto en la app: no es un cierre
        _fila(e.nombre_b, "X-9", vigencia=2026, fecha_recibo=None, fecha_maxima=None, fecha_respuesta=None),
    ]
    r = await e.cliente.post(f"{API}/cargas", headers=e.h("admin"), json=_carga(filas, vigencias=[2026]))
    assert r.status_code == 200, r.text
    for rad, orfeo, cierre, organismo in (
        ("X-2", "2026000000201", date(2026, 10, 20), e.nombre_a),
        ("X-4", "2026000000202", date(2026, 11, 5), e.nombre_a),
        ("X-6", "2026000000203", date(2026, 12, 1), e.nombre_b),
    ):
        await e.admin.execute(  # como el SQL Editor (sin usuario), solo para la prueba
            "update public.requerimientos set estado = 'cerrado', orfeo_salida = $2, fecha_cierre = $3"
            " where hist_key = $1",
            f"2026||{rad}|{organismo}",
            orfeo,
            cierre,
        )
    # Lo que la carga no deja escribir pero la tabla admite (filas viejas o editadas a mano): ente vacío y nulo,
    # tipo de organismo nulo y «Respondió» nulo.
    await e.admin.execute(
        "update public.historico_requerimientos set ente = '' where vigencia = 2026 and radicacion_ente = 'X-1'"
    )
    await e.admin.execute(
        "update public.historico_requerimientos set ente = null, tipo_organismo = null, respondio = null"
        " where vigencia = 2026 and radicacion_ente in ('X-5', 'X-9')"
    )
    # Un cierre de la app sobre una fila que ya estaba «A tiempo»: NO se aplica (aplicar_cierres)
    await e.admin.execute(
        "update public.requerimientos set estado = 'cerrado', orfeo_salida = '2026000000299', fecha_cierre = $2"
        " where hist_key = $1",
        f"2026||X-8|{e.nombre_a}",
        date(2026, 12, 10),
    )
    await e.admin.execute(
        "update public.historico_requerimientos set oportunidad = 'A tiempo'"
        " where vigencia = 2026 and radicacion_ente = 'X-8'"
    )


def _pares(cuerpo: bytes) -> Any:
    """El JSON con el ORDEN de las claves (para comparar también el orden, no solo el contenido)."""
    return json.loads(cuerpo, object_pairs_hook=list)


async def test_x100_la_lista_armada_en_la_base_es_igual_a_la_de_python_para_cada_rol(
    entorno: Entorno, monkeypatch: pytest.MonkeyPatch
) -> None:
    e = entorno
    await _cargar_casos_borde(e)
    rapidas: dict[str, bytes] = {}
    for clave in ("admin", "alcalde", "ci", "secA", "enlA", "secB"):
        r = await e.cliente.get(f"{API}/radicados", headers=e.h(clave))
        assert r.status_code == 200, r.text
        assert r.headers["content-type"] == "application/json"
        rapidas[clave] = r.content
    # El camino de antes (fila por fila en Python), con el mismo asunto completo
    monkeypatch.setattr(enmascarado.PoliticaAsunto, "entrega_completo", lambda *_: False)
    for clave, rapida in rapidas.items():
        lenta = await e.cliente.get(f"{API}/radicados", headers=e.h(clave))
        assert lenta.status_code == 200, lenta.text
        assert _pares(rapida) == _pares(lenta.content), clave
    supervision = json.loads(rapidas["admin"])
    por_rad = {f["rad"]: f for f in supervision["filas"] if f["v"] == 2026}
    assert {r for r, f in por_rad.items() if f["cerradaApp"]} == {"X-2", "X-4", "X-6"}
    assert por_rad["X-8"]["cerradaApp"] is False
    assert por_rad["X-1"]["ente"] == "—"
    assert por_rad["X-1"]["asu"].startswith('PRUEBA «comillas» "dobles" \\ barra\nsalto\ttab é ñ — 😀')
    assert (por_rad["X-5"]["ente"], por_rad["X-5"]["niv"], por_rad["X-5"]["resp"]) == ("—", "", 2)
    assert por_rad["X-7"]["asu"] is None
    assert supervision["corte"] == "2026-12-01"


async def test_x100_sin_filas_visibles_la_lista_armada_es_vacia(entorno: Entorno) -> None:
    e = entorno
    await e.admin.execute("delete from public.historico_requerimientos")
    r = await e.cliente.get(f"{API}/radicados", headers=e.h("admin"))
    assert r.status_code == 200, r.text
    assert await _solo_lo_de_la_app(e, r.json())


async def _solo_lo_de_la_app(e: Entorno, cuerpo: dict[str, Any]) -> bool:
    """Sin filas del Excel quedan solo los requerimientos registrados a mano en la app (fallas 11 y 12), sin corte."""
    manuales = await e.admin.fetch(
        "select radicado from public.requerimientos where hist_key is null order by radicado"
    )
    assert manuales  # la plantilla trae requerimientos ficticios registrados en la app
    assert [(f["orfE"], f["regApp"]) for f in cuerpo["filas"]] == [(m["radicado"], True) for m in manuales]
    assert cuerpo["corte"] == ""
    assert cuerpo["hoy"] == str(await e.admin.fetchval("select public.hoy_colombia()"))
    return True


async def test_x100_si_hay_asunto_que_ocultar_se_usa_el_camino_fila_por_fila(
    entorno: Entorno, monkeypatch: pytest.MonkeyPatch
) -> None:
    """La lista armada en la base solo vale sin asunto que ocultar: con una política que oculta (P-09), la ruta vuelve
    al camino de Python y el asunto sale con ``ocultar_datos_personales``."""
    e = entorno
    await _cargar_casos_borde(e)
    oculta = enmascarado.PoliticaAsunto(nombre="oculta", completo={})
    monkeypatch.setattr(enmascarado, "POLITICA_ASUNTO_VIGENTE", oculta)
    cuerpo = (await e.cliente.get(f"{API}/radicados", headers=e.h("admin"))).json()
    crudo = str(
        await e.admin.fetchval(
            "select asunto from public.historico_requerimientos where vigencia = 2026 and radicacion_ente = 'X-1'"
        )
    )
    x1 = next(f for f in cuerpo["filas"] if f["rad"] == "X-1" and f["v"] == 2026)
    assert x1["asu"] == enmascarado.ocultar_datos_personales(crudo)
    assert x1["asu"] != crudo


# --- Validación del PR #226 (docs/backend/VALIDACION_PR_226.md): BYTES idénticos entre los dos caminos ----------------


async def _cargar_bordes_del_validador(e: Entorno) -> None:
    """Además de ``_cargar_casos_borde``: datos que la carga del Excel no escribe pero la tabla admite (SQL Editor,
    filas viejas): caracteres de control (incluida la MARCA U+0001 en los textos y en la llave de un cierre que aplica),
    DEL, separadores de línea Unicode, BOM, «</script>», la secuencia literal ``\\u0001``, enteros negativos y grandes,
    una fecha con año de 3 cifras y dos filas con la MISMA llave (las dos reciben el cierre)."""
    await _cargar_casos_borde(e)
    raro = "a\x01b\x02c\x1fd\x7fe f g﻿h</script>\\u0001 «» \"'\r\n\t\b\f 😀 \U0010fffd"
    columnas = (
        "vigencia, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo, tipo_organismo, asunto,"
        " termino_dias_habiles, fecha_maxima, orfeo_respuesta, fecha_respuesta, respondio, tardia, oportunidad,"
        " retraso_dias_habiles, dias_habiles_responder"
    )
    sql = f"insert into public.historico_requerimientos ({columnas}) values" + (
        " ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)"
    )
    filas: list[tuple[Any, ...]] = [
        # rad, orfeo de entrada y ente con la marca: cierre que aplica sobre una llave con \x01
        (
            2026,
            "Y\x01-1",
            raro,
            "OE\x01",
            date(2026, 10, 1),
            e.nombre_a,
            raro,
            raro,
            15,
            date(2026, 10, 22),
            None,
            None,
            "No",
            "No",
            ABIERTO,
            None,
            None,
        ),
        (
            2026,
            "Y-2",
            "\x01",
            None,
            date(999, 1, 2),
            e.nombre_b,
            "",
            "\x01",
            -2147483648,
            date(999, 1, 3),
            "\x01",
            date(999, 1, 4),
            "Sí",
            "No",
            "A tiempo",
            2147483647,
            0,
        ),
        # dos filas con la MISMA llave, «Pendiente en término»: el cierre se aplica a las dos
        (
            2026,
            "Y-3",
            None,
            None,
            None,
            e.nombre_a,
            None,
            "",
            None,
            None,
            None,
            None,
            None,
            None,
            "Pendiente en término",
            None,
            None,
        ),
        (
            2026,
            "Y-3",
            None,
            None,
            None,
            e.nombre_a,
            None,
            "",
            None,
            None,
            None,
            date(2030, 1, 1),  # respuesta del Excel que el cierre de la app reemplaza: NO cuenta para el corte
            None,
            None,
            "Pendiente en término",
            None,
            None,
        ),
    ]
    for f in filas:
        await e.admin.execute(sql, *f)
    # Cierres de la app de esas llaves (requerimientos que vienen del histórico, como los siembra la carga)
    for n, (llave, orfeo, cierre) in enumerate(
        (
            (f"2026|OE\x01|Y\x01-1|{e.nombre_a}", "2026000000901", date(2026, 11, 3)),
            (f"2026||Y-3|{e.nombre_a}", "2026000000902", date(2026, 12, 2)),
        )
    ):
        await e.admin.execute(  # copia de un requerimiento sembrado por la carga, con otra llave (solo la prueba)
            "insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion,"
            " fecha_limite, estado, orfeo_salida, fecha_cierre, hist_key)"
            " select $5, r.vigencia, r.ente_id, r.dependencia_id, r.asunto, r.fecha_radicacion, r.fecha_limite,"
            " 'cerrado', $2, $3, $1 from public.requerimientos r where r.hist_key = $4",
            llave,
            orfeo,
            cierre,
            f"2026||X-2|{e.nombre_a}",
            f"2026VA00090{n}",
        )


async def test_validador_226_bytes_identicos_entre_los_dos_caminos_para_cada_rol(
    entorno: Entorno, monkeypatch: pytest.MonkeyPatch
) -> None:
    e = entorno
    await _cargar_bordes_del_validador(e)
    rapidas: dict[str, bytes] = {}
    for clave in ("admin", "alcalde", "ci", "secA", "enlA", "secB"):
        r = await e.cliente.get(f"{API}/radicados", headers=e.h(clave))
        assert r.status_code == 200, r.text
        rapidas[clave] = r.content
    monkeypatch.setattr(enmascarado.PoliticaAsunto, "entrega_completo", lambda *_: False)
    for clave, rapida in rapidas.items():
        lenta = await e.cliente.get(f"{API}/radicados", headers=e.h(clave))
        assert lenta.status_code == 200, lenta.text
        assert rapida == lenta.content, clave  # bytes, no solo el contenido
    filas = [f for f in json.loads(rapidas["admin"])["filas"] if f["v"] == 2026]
    y1 = next(f for f in filas if f["rad"] == "Y\x01-1")
    assert (y1["cerradaApp"], y1["orfR"], y1["fresp"]) == (True, "2026000000901", "2026-11-03")
    assert [f["cerradaApp"] for f in filas if f["rad"] == "Y-3"] == [True, True]
    assert json.loads(rapidas["admin"])["corte"] == "2026-12-02"  # el cierre de Y-3, no la respuesta de 2030
    # La dependencia A ve sus filas con la marca y la B no las ve (RLS igual en los dos caminos)
    assert any(f["rad"] == "Y\x01-1" for f in json.loads(rapidas["secA"])["filas"])
    assert not any(f["rad"] == "Y\x01-1" for f in json.loads(rapidas["secB"])["filas"])
    assert all(f["org"] == e.nombre_b for f in json.loads(rapidas["secB"])["filas"])


# --- Histórico por partes (docs/backend/RENDIMIENTO_X100.md §5): unir las partes = la lista completa, BYTE a byte ----

ROLES_PARTES = ("admin", "alcalde", "ci", "secA", "enlA", "secB")


async def _cargar_vigencias_intercaladas(e: Entorno) -> None:
    """Sobre los bordes del validador (todo 2026): filas de 2024 y 2025 de las dos dependencias INTERCALADAS por ``id``
    con más filas de 2026 (como queda el histórico al recargar una vigencia vieja), con un cierre que aplica en 2025."""
    await _cargar_bordes_del_validador(e)
    for n in range(30):
        vigencia = (2024, 2026, 2025)[n % 3]
        await e.admin.execute(
            "insert into public.historico_requerimientos (vigencia, radicacion_ente, ente, organismo, asunto,"
            " fecha_recibo, fecha_maxima, respondio, oportunidad) values ($1, $2, 'Ente «ficticio»', $3, $4, $5, $6,"
            " 'No', $7)",
            vigencia,
            f"P-{n}",
            e.nombre_a if n % 2 else e.nombre_b,
            f'PRUEBA parte {n} "x" \\ é',
            date(vigencia, 1 + n % 12, 1 + n % 27),
            date(vigencia, 1 + n % 12, 28),
            ABIERTO if n % 4 == 0 else "Pendiente en término",
        )
    await e.admin.execute(  # un cierre de la app en 2025 (copia de un requerimiento sembrado, solo la prueba)
        "insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion,"
        " fecha_limite, estado, orfeo_salida, fecha_cierre, hist_key)"
        " select '2025PA000001', r.vigencia, r.ente_id, r.dependencia_id, r.asunto, r.fecha_radicacion,"
        " r.fecha_limite, 'cerrado', '2025000000777', $2, $1 from public.requerimientos r where r.hist_key = $3",
        f"2025||P-8|{e.nombre_b}",
        date(2025, 12, 30),
        f"2026||X-2|{e.nombre_a}",
    )


def _filas_crudas(cuerpo: bytes) -> list[tuple[int, int, str]]:
    """(``i``, ``v``, texto EXACTO de la fila) tomados de los bytes de la respuesta (``raw_decode``, sin reescribir)."""
    texto = cuerpo.decode("utf-8")
    assert texto.startswith('{"filas":[')
    decodificador = json.JSONDecoder()
    pos, salida = len('{"filas":['), []
    while texto[pos] != "]":
        objeto, fin = decodificador.raw_decode(texto, pos)
        salida.append((int(objeto["i"]), int(objeto["v"]), texto[pos:fin]))
        pos = fin + (1 if texto[fin] == "," else 0)
    assert texto[pos:].startswith('],"corte":')
    return salida


async def _pedir(e: Entorno, clave: str, **parametros: int) -> bytes:
    r = await e.cliente.get(f"{API}/radicados", headers=e.h(clave), params=parametros)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/json"
    return r.content


async def _todas_las_paginas(e: Entorno, clave: str, limite: int, vigencia: int | None = None) -> list[bytes]:
    paginas, desde = [], 0
    while True:
        extra = {"vigencia": vigencia} if vigencia is not None else {}
        cuerpo = await _pedir(e, clave, desde=desde, limite=limite, **extra)
        paginas.append(cuerpo)
        filas = _filas_crudas(cuerpo)
        if len(filas) < limite:
            return paginas
        desde = filas[-1][0] + 1


async def test_partes_unir_las_paginas_y_las_vigencias_da_la_lista_completa_byte_a_byte_por_rol(
    entorno: Entorno,
) -> None:
    e = entorno
    await _cargar_vigencias_intercaladas(e)
    for clave in ROLES_PARTES:
        completa = await _pedir(e, clave)
        todas = _filas_crudas(completa)
        corte = json.loads(completa)["corte"]
        assert [i for i, _, _ in todas] == list(range(len(todas)))
        # Las partes traen solo las filas del Excel; lo registrado en la app va al final y solo en la lista completa
        filas = [f for f in todas if not json.loads(f[2])["regApp"]]
        assert filas, clave
        assert todas[: len(filas)] == filas, clave
        # Por páginas: unir el texto de las filas de cada página con «,» da EXACTAMENTE el de la lista completa
        texto_filas = ",".join(f for _, _, f in filas).encode("utf-8")
        for limite in (1, 2, 7, len(filas) - 1, len(filas), len(filas) + 1):
            if limite < 1:
                continue
            paginas = await _todas_las_paginas(e, clave, limite)
            unidas = ",".join(f for p in paginas for _, _, f in _filas_crudas(p)).encode("utf-8")
            assert unidas == texto_filas, (clave, limite)
            assert max(json.loads(p)["corte"] for p in paginas) == corte, (clave, limite)
        # Por vigencia: cada una trae exactamente sus filas de la lista completa (misma i, mismos bytes) y juntas
        # son la lista completa
        juntas: dict[int, str] = {}
        cortes = []
        for vigencia in sorted({v for _, v, _ in filas}):
            for limite in (3, 100_000):
                paginas = await _todas_las_paginas(e, clave, limite, vigencia)
                propias = [(i, f) for p in paginas for i, _, f in _filas_crudas(p)]
                assert propias == [(i, f) for i, v, f in filas if v == vigencia], (clave, vigencia, limite)
            juntas.update(propias)
            cortes.append(json.loads(await _pedir(e, clave, vigencia=vigencia))["corte"])
        assert juntas == {i: f for i, _, f in filas}, clave
        assert max(cortes) == corte, clave


async def test_partes_los_dos_caminos_dan_los_mismos_bytes_por_rol(
    entorno: Entorno, monkeypatch: pytest.MonkeyPatch
) -> None:
    e = entorno
    await _cargar_vigencias_intercaladas(e)
    pedidos: list[dict[str, int]] = [
        {"vigencia": 2025},
        {"vigencia": 2026, "desde": 5, "limite": 4},
        {"desde": 3, "limite": 11},
        {"limite": 1},
        {"desde": 10_000},
        {"vigencia": 2000},
    ]
    rapidas = {(c, n): await _pedir(e, c, **p) for c in ROLES_PARTES for n, p in enumerate(pedidos)}
    monkeypatch.setattr(enmascarado.PoliticaAsunto, "entrega_completo", lambda *_: False)
    for (clave, n), rapida in rapidas.items():
        assert rapida == await _pedir(e, clave, **pedidos[n]), (clave, pedidos[n])
    hoy = str(await e.admin.fetchval("select public.hoy_colombia()"))
    vacia = b'{"filas":[],"corte":"","hoy":"' + hoy.encode() + b'"}'
    assert rapidas[("admin", 4)] == vacia
    assert rapidas[("admin", 5)] == vacia


async def test_partes_un_rol_no_ve_mas_filas_que_en_su_lista_completa(entorno: Entorno) -> None:
    """Una dependencia que pide por vigencia o por posiciones (también las que en la lista de supervisión son de otra
    dependencia) solo recibe filas de su lista completa: la posición es la de SU lista y la RLS se aplica igual."""
    e = entorno
    await _cargar_vigencias_intercaladas(e)
    supervision = _filas_crudas(await _pedir(e, "admin"))
    for clave, nombre in (("secA", e.nombre_a), ("enlA", e.nombre_a), ("secB", e.nombre_b)):
        propias = _filas_crudas(await _pedir(e, clave))
        assert {json.loads(f)["org"] for _, _, f in propias} == {nombre}
        assert len(propias) < len(supervision)
        for desde in range(0, len(supervision) + 2, 5):
            for vigencia in (None, 2024, 2025, 2026):
                extra = {"vigencia": vigencia} if vigencia is not None else {}
                parte = _filas_crudas(await _pedir(e, clave, desde=desde, limite=4, **extra))
                assert set(parte) <= set(propias), (clave, desde, vigencia)
                assert all(json.loads(f)["org"] == nombre for _, _, f in parte)
        assert _filas_crudas(await _pedir(e, clave, desde=len(propias))) == []


# --- Lectura condicional (ETag / 304; docs/backend/RENDIMIENTO_X100.md §6) --------------------------------------------


async def _condicional(e: Entorno, clave: str, etiqueta: str | None = None) -> httpx2.Response:
    extra = {} if etiqueta is None else {"If-None-Match": etiqueta}
    return await e.cliente.get(f"{API}/radicados", headers={**e.h(clave), **extra})


async def test_condicional_304_solo_si_la_lista_de_ese_usuario_es_identica(entorno: Entorno) -> None:
    e = entorno
    await _cargar_bordes_del_validador(e)
    listas = {c: await _condicional(e, c) for c in ("admin", "alcalde", "ci", "secA", "enlA", "secB")}
    for clave, r in listas.items():
        assert r.status_code == 200, r.text
        for otra, suya in listas.items():  # la etiqueta de otra persona solo vale si ve EXACTAMENTE lo mismo
            visto = await _condicional(e, clave, suya.headers["etag"])
            if suya.content == r.content:
                assert (visto.status_code, visto.content) == (304, b""), (clave, otra)
                assert visto.headers["etag"] == r.headers["etag"]
            else:
                assert (visto.status_code, visto.content) == (200, r.content), (clave, otra)
    assert listas["admin"].content == listas["ci"].content != listas["secA"].content != listas["secB"].content


async def test_condicional_cualquier_cambio_en_la_base_se_ve_en_la_siguiente_lectura(entorno: Entorno) -> None:
    """Incluye lo que NO está en el texto armado por la base: la fila que un cierre de la app reemplaza y el cierre."""
    e = entorno
    await _cargar_casos_borde(e)
    cambios = (
        "update public.historico_requerimientos set asunto = 'otro' where radicacion_ente = 'X-1' and vigencia = 2026",
        "update public.historico_requerimientos set asunto = 'otro' where radicacion_ente = 'X-2' and vigencia = 2026",
        "update public.historico_requerimientos set fecha_maxima = '2026-10-19'"
        " where radicacion_ente = 'X-2' and vigencia = 2026",
        "update public.requerimientos set orfeo_salida = '2026000000999' where hist_key like '2026||X-2|%'",
        "update public.requerimientos set fecha_cierre = '2026-10-28' where hist_key like '2026||X-2|%'",
        "update public.requerimientos set estado = 'abierto', orfeo_salida = null, fecha_cierre = null"
        " where hist_key like '2026||X-2|%'",
        "delete from public.historico_requerimientos where radicacion_ente = 'X-9' and vigencia = 2026",
        "delete from public.historico_requerimientos",
    )
    antes = await _condicional(e, "admin")
    vistas = {antes.headers["etag"]}
    for cambio in cambios:
        assert not (await e.admin.execute(cambio)).endswith(" 0"), cambio
        r = await _condicional(e, "admin", antes.headers["etag"])
        assert r.status_code == 200, cambio
        assert r.content != antes.content, cambio
        assert r.headers["etag"] not in vistas, cambio
        assert (await _condicional(e, "admin", r.headers["etag"])).status_code == 304, cambio
        vistas.add(r.headers["etag"])
        antes = r
    assert await _solo_lo_de_la_app(e, antes.json())


async def test_validador_242_otra_dependencia_otro_rol_aal1_o_cuenta_inactiva_nunca_reciben_304(
    entorno: Entorno,
) -> None:
    """La etiqueta no abre nada: los permisos se deciden en cada petición, antes que el 304."""
    e = entorno
    await _cargar_bordes_del_validador(e)
    admin, sec_a, sec_b = [await _condicional(e, c) for c in ("admin", "secA", "secB")]
    cuenta = e.plantilla.cuentas["secA"].id
    # la MISMA cuenta pasa a otra dependencia: con su etiqueta de antes recibe la lista de la nueva
    await e.admin.execute(
        "update public.profiles set dependencia_id = $2 where id = $1", cuenta, e.plantilla.dependencias["B"]
    )
    movida = await _condicional(e, "secA", sec_a.headers["etag"])
    assert (movida.status_code, movida.content) == (200, sec_b.content)
    # pasa a un rol de supervisión: ve todo
    await e.admin.execute("update public.profiles set rol = 'control_interno' where id = $1", cuenta)
    ascendida = await _condicional(e, "secA", movida.headers["etag"])
    assert (ascendida.status_code, ascendida.content) == (200, admin.content)
    # administrador sin segundo factor y cuenta desactivada: ni con la etiqueta correcta
    aal1 = {**cabecera(token_de(e.plantilla.cuentas["admin"].id, "aal1")), "If-None-Match": admin.headers["etag"]}
    assert (await e.cliente.get(f"{API}/radicados", headers=aal1)).status_code == 403
    await e.admin.execute("update public.profiles set activo = false where id = $1", cuenta)
    assert (await _condicional(e, "secA", ascendida.headers["etag"])).status_code == 403


async def test_validador_242_mismo_id_reescrito_bloqueos_y_vacuum(entorno: Entorno) -> None:
    """Borrar e insertar con el MISMO id (una restauración), un cambio deshecho, filas bloqueadas y VACUUM FREEZE."""
    e = entorno
    await _cargar_casos_borde(e)
    antes = await _condicional(e, "admin")
    etiqueta = antes.headers["etag"]
    # nada de esto cambia lo que se ve: la etiqueta sigue valiendo
    async with e.admin.transaction():
        await e.admin.execute("select id from public.historico_requerimientos for update")
    cambio = e.admin.transaction()
    await cambio.start()
    await e.admin.execute("update public.historico_requerimientos set asunto = 'sin confirmar'")
    assert (await _condicional(e, "admin", etiqueta)).status_code == 304  # nadie ve lo que no se ha confirmado
    await cambio.rollback()
    await e.admin.execute("vacuum (freeze) public.historico_requerimientos")
    assert (await _condicional(e, "admin", etiqueta)).status_code == 304
    # los mismos id con otro contenido, en una sola transacción
    async with e.admin.transaction():
        await e.admin.execute("create temp table copia on commit drop as table public.historico_requerimientos")
        await e.admin.execute("delete from public.historico_requerimientos")
        await e.admin.execute("update copia set asunto = 'restaurado'")
        await e.admin.execute("insert into public.historico_requerimientos overriding system value table copia")
    despues = await _condicional(e, "admin", etiqueta)
    assert despues.status_code == 200
    assert [f["i"] for f in despues.json()["filas"]] == [f["i"] for f in antes.json()["filas"]]
    assert {f["asu"] for f in despues.json()["filas"] if not f["regApp"]} == {"restaurado"}
