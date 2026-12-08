"""Fixtures de integración (B-21): una base PostgreSQL temporal por ejecución de pytest.

Necesitan un servidor PostgreSQL de PRUEBA indicado con la variable ``CE_PG_ADMIN_URL`` (un usuario con permiso de crear
bases y roles), por ejemplo ``postgresql://postgres@127.0.0.1:54329/postgres`` en el equipo de desarrollo. Sin la
variable, estas pruebas se OMITEN y lo dicen; con ``CE_EXIGIR_BD=1`` (lo pone GitHub Actions) la falta de base es un
ERROR, para que en Actions nunca se omitan en silencio.
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator, Iterator

import asyncpg
import httpx2
import pytest

from control_entes.core import contexto_bd
from control_entes.core.almacen import AlmacenEnMemoria
from control_entes.core.bd import crear_pool
from control_entes.main import crear_app
from tests.ayudas import VerificadorSimulado
from tests.ayudas_funciones import FuncionesSimuladas
from tests.conftest import config_de_prueba
from tests.integracion.preparar_bd import (
    BaseDePrueba,
    borrar_base_de_prueba,
    crear_base_de_prueba,
    ejecutar,
)

VAR_URL = "CE_PG_ADMIN_URL"
VAR_EXIGIR = "CE_EXIGIR_BD"


def _sin_base(motivo: str) -> None:
    if os.environ.get(VAR_EXIGIR) == "1":
        pytest.fail(f"{motivo} (CE_EXIGIR_BD=1: en Actions las pruebas de integración no se pueden omitir).")
    pytest.skip(f"{motivo}. Defina {VAR_URL} para correr las pruebas de integración.")


@pytest.fixture(scope="session")
def url_servidor() -> str:
    url = os.environ.get(VAR_URL, "").strip()
    if not url:
        _sin_base(f"Falta {VAR_URL}")
    return url


@pytest.fixture(scope="session")
def base(url_servidor: str) -> Iterator[BaseDePrueba]:
    """Base temporal con 00_instalar_todo.sql, datos ficticios y el rol ce_app; se borra al terminar."""
    try:
        creada = crear_base_de_prueba(url_servidor)
    except (OSError, asyncpg.PostgresError) as exc:
        _sin_base(f"No se pudo preparar la base de prueba ({type(exc).__name__})")
        raise  # pragma: no cover - _sin_base siempre omite o falla
    try:
        yield creada
    finally:
        borrar_base_de_prueba(creada)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
async def conexion_admin(base: BaseDePrueba) -> AsyncIterator[asyncpg.Connection[asyncpg.Record]]:
    """Conexión de administrador a la base de prueba (para preparar y comprobar; el backend nunca la usa)."""
    con = await asyncpg.connect(base.url_admin)
    try:
        yield con
    finally:
        await con.close()


@pytest.fixture
async def pool(base: BaseDePrueba) -> AsyncIterator[asyncpg.Pool[asyncpg.Record]]:
    """Pool del backend (rol ce_app). Con una sola conexión para poder ver reutilizarla."""
    p = await crear_pool(base.url_app, min_size=1, max_size=1)
    try:
        yield p
    finally:
        await p.close()


@pytest.fixture(autouse=True)
def sql_libre_en_las_pruebas_de_integracion(monkeypatch: pytest.MonkeyPatch) -> None:
    """Estas pruebas mandan a propósito SQL que la lista blanca rechaza (``set_config``, ``commit``, objetos temporales)
    para comprobar las OTRAS barreras (rol, identidad, ``DISCARD ALL``). Por eso la revisión de SQL
    en ejecución se apaga aquí; ``test_sql_en_ejecucion.py`` la enciende y comprueba que, encendida (como en
    producción), rechaza todo."""
    monkeypatch.setattr(contexto_bd, "_REVISAR_SQL_POR_DEFECTO", False)


__all__ = ["ejecutar"]


@pytest.fixture
def sql_revisado_como_en_produccion(monkeypatch: pytest.MonkeyPatch) -> None:
    """Para las pruebas de la API (B-24 a B-26): la lista blanca de SQL ENCENDIDA, como en producción, para comprobar
    que las consultas de los módulos la pasan. Se pide explícitamente y se aplica después del fixture de arriba."""
    monkeypatch.setattr(contexto_bd, "_REVISAR_SQL_POR_DEFECTO", True)


@pytest.fixture
async def cliente_api(
    pool: asyncpg.Pool[asyncpg.Record], sql_revisado_como_en_produccion: None
) -> AsyncIterator[httpx2.AsyncClient]:
    """Cliente HTTP de la aplicación REAL (rutas de los módulos) con el pool de ``ce_app`` y los perfiles leídos de la
    base (``core/perfiles_bd.py``). Solo el verificador de tokens es el simulado (HS256 con clave de la prueba) y el
    almacén de archivos es la simulación en memoria (``core/almacen.py``, B-30; uno nuevo y vacío por prueba) y las
    funciones del servidor, la simulación de ``tests/ayudas_funciones.py`` (B-37; nunca se llama a Supabase).
    Usa el transporte ASGI en el MISMO bucle de eventos que el pool (``TestClient`` usaría otro hilo y otro bucle)."""
    app = crear_app(
        config_de_prueba(),
        verificador=VerificadorSimulado(),
        pool=pool,
        almacen=AlmacenEnMemoria(),
        funciones=FuncionesSimuladas(),
    )
    transporte = httpx2.ASGITransport(app=app)
    async with httpx2.AsyncClient(transport=transporte, base_url="http://backend.prueba") as cliente:
        yield cliente
