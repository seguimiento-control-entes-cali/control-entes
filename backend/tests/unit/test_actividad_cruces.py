"""B-33, sin base: valores por defecto iguales a la 3.0, casos de uso y revisión de los cuerpos.

Fuente de los valores por defecto: ``registrarNotificacion`` y ``registrarInforme`` de la 3.0
(``frontend/src/datos/supabase/index.ts:475-497``); «vacío = borrar» de ``guardarTema`` y ``guardarRevision``
(``index.ts:1094-1105``).
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient

from control_entes.core.sesion import Rol
from control_entes.main import crear_app
from control_entes.modules.actividad.dominio.modelos import (
    MENSAJE_CORTE,
    InformeNuevo,
    NotificacionNueva,
    fila_de_informe,
    fila_de_notificacion,
)
from control_entes.modules.cruces.aplicacion import casos as casos_cruces
from control_entes.modules.cruces.dominio.modelos import RevisionCruce, TemaManual
from control_entes.shared.errores import DatosRechazados
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


# --- actividad: valores por defecto ----------------------------------------------------------------------------------


def test_notificacion_minima_con_los_valores_por_defecto_de_la_3_0() -> None:
    fila = fila_de_notificacion(NotificacionNueva(org="Secretaría X", n=2))
    assert (fila.destinatario, fila.telefono, fila.correo, fila.plantilla, fila.canal, fila.mensaje) == (
        "",
        "",
        "",
        "",
        "whatsapp",
        "",
    )
    assert (fila.organismo, fila.n_items) == ("Secretaría X", 2)


def test_canal_vacio_es_whatsapp_pero_plantilla_vacia_se_queda_vacia() -> None:
    """``n.canal || 'whatsapp'`` frente a ``n.tpl ?? ''`` (``index.ts:481`` y ``:483``)."""
    fila = fila_de_notificacion(NotificacionNueva(org="X", n=1, canal="", tpl="", mensaje="", nombre=""))
    assert fila.canal == "whatsapp"
    assert fila.plantilla == ""
    con_datos = fila_de_notificacion(
        NotificacionNueva(org="X", n=1, canal="correo", tpl="t1", tel="573001112233", correo="a@cali.gov.co")
    )
    assert (con_datos.canal, con_datos.plantilla, con_datos.telefono, con_datos.correo) == (
        "correo",
        "t1",
        "573001112233",
        "a@cali.gov.co",
    )


def test_informe_con_corte_vacio_guarda_null_y_con_fecha_la_fecha() -> None:
    assert fila_de_informe(InformeNuevo("Todas las dependencias", "2026", "", 3, "h")).corte is None
    assert fila_de_informe(InformeNuevo("X", "2026", "2026-12-07", 3, "h")).corte == date(2026, 12, 7)


@pytest.mark.parametrize("corte", ["07/12/2026", "2026-13-01", "20261207", "hoy", "2026-W49-1", "2026-12-7 "])
def test_informe_con_corte_mal_escrito_es_datos_rechazados(corte: str) -> None:
    with pytest.raises(DatosRechazados, match="AAAA-MM-DD") as exc:
        fila_de_informe(InformeNuevo("X", "2026", corte, 3, "h"))
    assert str(exc.value) == MENSAJE_CORTE


# --- cruces: vacío = borrar -------------------------------------------------------------------------------------------


class _CrucesEnMemoria:
    def __init__(self) -> None:
        self.llamadas: list[tuple[Any, ...]] = []

    async def temas(self) -> dict[str, TemaManual]:
        return {}

    async def revisiones(self) -> dict[str, RevisionCruce]:
        return {}

    async def guardar_tema(self, llave: str, tema: str) -> None:
        self.llamadas.append(("guardar_tema", llave, tema))

    async def quitar_tema(self, llave: str) -> None:
        self.llamadas.append(("quitar_tema", llave))

    async def guardar_revision(self, clave: str, estado: str, nota: str) -> None:
        self.llamadas.append(("guardar_revision", clave, estado, nota))

    async def quitar_revision(self, clave: str) -> None:
        self.llamadas.append(("quitar_revision", clave))


@pytest.mark.anyio
async def test_tema_y_revision_vacios_borran_la_decision_y_con_valor_la_guardan() -> None:
    repo = _CrucesEnMemoria()
    await casos_cruces.guardar_tema(repo, "2026|1|R/1|Dep", "fiscal")
    await casos_cruces.guardar_tema(repo, "2026|1|R/1|Dep", "")
    await casos_cruces.guardar_revision(repo, "ID|x", "confirmado", "nota")
    await casos_cruces.guardar_revision(repo, "ID|x", "", "se ignora")
    assert repo.llamadas == [
        ("guardar_tema", "2026|1|R/1|Dep", "fiscal"),
        ("quitar_tema", "2026|1|R/1|Dep"),
        ("guardar_revision", "ID|x", "confirmado", "nota"),
        ("quitar_revision", "ID|x"),
    ]


# --- cuerpos de las rutas, sin base ----------------------------------------------------------------------------------


@pytest.fixture
def cliente_admin() -> tuple[TestClient, dict[str, str]]:
    perfiles = PerfilesSimulados()
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    return TestClient(app), cabecera(token_de(perfiles.agregar(Rol.ADMIN), "aal2"))


@pytest.mark.parametrize(
    ("ruta", "metodo", "cuerpo"),
    [
        ("/api/v1/actividad/notificaciones", "POST", {"org": "X"}),
        ("/api/v1/actividad/notificaciones", "POST", {"org": "X", "n": 1, "ts": "2026-01-01"}),
        ("/api/v1/actividad/notificaciones", "POST", {"org": "X", "n": 1, "usuario": "otro"}),
        ("/api/v1/actividad/notificaciones", "POST", {"org": "X", "n": "1"}),
        ("/api/v1/actividad/notificaciones", "POST", {"org": "X" * 501, "n": 1}),
        ("/api/v1/actividad/informes", "POST", {"alcance": "X", "vigencias": "2026", "corte": "", "n": 1}),
        (
            "/api/v1/actividad/informes",
            "POST",
            {"alcance": "X", "vigencias": "2026", "corte": "", "n": 1, "huella": "h", "generado_por": "otro"},
        ),
        ("/api/v1/cruces/temas", "PUT", {"llave": "", "tema": "fiscal"}),
        ("/api/v1/cruces/temas", "PUT", {"llave": "k", "tema": "fiscal", "usuario": "otro"}),
        ("/api/v1/cruces/revisiones", "PUT", {"clave": "k"}),
        ("/api/v1/cruces/revisiones", "PUT", {"clave": "k", "estado": "confirmado", "updated_at": "ayer"}),
    ],
)
def test_cuerpos_incompletos_o_con_campos_ajenos_se_rechazan_con_422(
    cliente_admin: tuple[TestClient, dict[str, str]], ruta: str, metodo: str, cuerpo: dict[str, Any]
) -> None:
    """Quién y cuándo los pone la base (``auth.uid()``, ``firmar_decision``): un cuerpo que intente fijarlos se
    rechaza."""
    cliente, h = cliente_admin
    assert cliente.request(metodo, ruta, json=cuerpo, headers=h).status_code == 422


@pytest.mark.parametrize(
    ("ruta", "metodo", "cuerpo"),
    [
        ("/api/v1/actividad/notificaciones", "POST", {"org": "X", "n": 1}),
        (
            "/api/v1/actividad/informes",
            "POST",
            {"alcance": "X", "vigencias": "2026", "corte": "", "n": 1, "huella": "h"},
        ),
        ("/api/v1/cruces/temas", "PUT", {"llave": "2026|1|R/1?#|Dep", "tema": ""}),
        ("/api/v1/cruces/revisiones", "PUT", {"clave": "k", "estado": ""}),
    ],
)
def test_cuerpos_validos_pasan_la_revision_y_sin_base_responden_503(
    cliente_admin: tuple[TestClient, dict[str, str]], ruta: str, metodo: str, cuerpo: dict[str, Any]
) -> None:
    cliente, h = cliente_admin
    assert cliente.request(metodo, ruta, json=cuerpo, headers=h).status_code == 503
