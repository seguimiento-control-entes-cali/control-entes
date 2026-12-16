"""AD-33 (DISENO_BACKEND §27): toda fecha y hora sale con el texto de PostgREST, en TODOS los módulos.

Que ``marca_como_postgresql`` escribe lo mismo que ``to_jsonb`` lo prueba la base real en
``tests/integracion/test_planes_api.py``; aquí, que cada módulo la usa (``isoformat`` escribiría ``.160040``)."""

from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime
from typing import Any

import pytest

from control_entes.modules.actividad.infraestructura.repositorio_bd import RepositorioActividadBd
from control_entes.modules.auditoria.infraestructura.repositorio_bd import RepositorioAuditoriaBd
from control_entes.modules.cruces.infraestructura.repositorio_bd import RepositorioCrucesBd
from control_entes.modules.requerimientos.infraestructura.repositorio_bd import RepositorioRequerimientosBd
from control_entes.modules.sistema.infraestructura.repositorio_bd import RepositorioSistemaBd
from control_entes.shared.fechas import marca_como_postgresql

pytestmark = pytest.mark.anyio
MARCA = datetime(2026, 7, 1, 15, 0, 0, 160040, tzinfo=UTC)
TEXTO = "2026-07-01T15:00:00.16004+00:00"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.mark.parametrize(
    ("marca", "texto"),
    [
        (MARCA, TEXTO),
        (MARCA.replace(microsecond=0), "2026-07-01T15:00:00+00:00"),
        (MARCA.replace(microsecond=100000), "2026-07-01T15:00:00.1+00:00"),
        (MARCA.replace(microsecond=1), "2026-07-01T15:00:00.000001+00:00"),
    ],
)
def test_sin_ceros_a_la_derecha(marca: datetime, texto: str) -> None:
    assert marca_como_postgresql(marca) == texto


class Fila(dict[str, Any]):
    """Una fila con las columnas de fecha que se piden y «1» en las demás."""

    def __missing__(self, _clave: str) -> str:
        return "1"


class Transacciones:
    def __init__(self, fila: Fila) -> None:
        self._fila = fila

    @asynccontextmanager
    async def abrir(self, **_: object) -> AsyncIterator[Transacciones]:
        yield self

    async def fetch(self, *_: object) -> list[Fila]:
        return [self._fila]


CASOS: dict[str, tuple[dict[str, Any], Callable[[Any], Awaitable[object]]]] = {
    "actividad: accesos": ({"ultimo": MARCA}, lambda t: RepositorioActividadBd(t).ultimos_accesos()),
    "actividad: notificaciones": ({"created_at": MARCA}, lambda t: RepositorioActividadBd(t).notificaciones(1)),
    "actividad: informes": (
        {"created_at": MARCA, "corte": date(2026, 7, 1)},
        lambda t: RepositorioActividadBd(t).informes(1),
    ),
    "auditoria": (
        {"created_at": MARCA, "payload": "{}", "cambios": "{}"},
        lambda t: RepositorioAuditoriaBd(t).eventos_recientes(1),
    ),
    "cruces: temas": ({"updated_at": MARCA}, lambda t: RepositorioCrucesBd(t).temas()),
    "cruces: revisiones": ({"updated_at": MARCA}, lambda t: RepositorioCrucesBd(t).revisiones()),
    "requerimientos": (
        {
            "escalado_at": MARCA,
            "estado": "abierto",
            "fecha_radicacion": date(2026, 7, 1),
            "fecha_limite": date(2026, 7, 2),
        },
        lambda t: RepositorioRequerimientosBd(t).lista(2026),
    ),
    "sistema: eventos": ({"created_at": MARCA, "detalle": "{}"}, lambda t: RepositorioSistemaBd(t).eventos()),
    "sistema: cargas": (
        {"created_at": MARCA, "vigencias": [2026]},
        lambda t: RepositorioSistemaBd(t).ultimas_cargas(),
    ),
}


@pytest.mark.parametrize("caso", CASOS)
async def test_cada_modulo_entrega_el_texto_de_postgrest(caso: str) -> None:
    fila, leer = CASOS[caso]
    resultado = repr(await leer(Transacciones(Fila(fila))))
    assert TEXTO in resultado
    assert ".160040" not in resultado
