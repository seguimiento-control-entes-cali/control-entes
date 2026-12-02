"""Fixtures comunes."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from control_entes.core.config import Config, Entorno
from control_entes.main import crear_app
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, agregar_rutas_de_prueba

RAIZ_BACKEND = Path(__file__).resolve().parents[1]
RAIZ_REPOSITORIO = RAIZ_BACKEND.parent


def config_de_prueba(entorno: Entorno = "desarrollo") -> Config:
    return Config(entorno=entorno, origenes_permitidos=("https://app.ejemplo.test",))


@pytest.fixture
def perfiles() -> PerfilesSimulados:
    return PerfilesSimulados()


@pytest.fixture
def app(perfiles: PerfilesSimulados) -> FastAPI:
    """Aplicación con sesión simulada y las rutas de prueba (una de ellas SIN regla, a propósito)."""
    aplicacion = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    agregar_rutas_de_prueba(aplicacion)
    return aplicacion


@pytest.fixture
def cliente(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c
