"""Servidor de prueba del monitor con VARIOS procesos (lo levanta ``tests/contrato/test_monitor_procesos.py``).

La aplicación real, configurada por variables ``CE_*``, más una ruta que falla a propósito y otra que dice qué proceso
responde. Solo existe en las pruebas; no usa base, ni Supabase, ni sesión.
"""

from __future__ import annotations

import os

from fastapi import FastAPI

from control_entes.core.config import Config
from control_entes.core.permisos import acceso_publico
from control_entes.main import crear_app

RUTA_QUE_FALLA = "/api/v1/planes/prueba/falla"


async def _falla() -> None:
    raise RuntimeError("falla simulada")


def _proceso() -> dict[str, int]:
    return {"pid": os.getpid()}


def crear() -> FastAPI:
    app = crear_app(Config.desde_entorno(os.environ))
    app.add_api_route(RUTA_QUE_FALLA, _falla, methods=["GET"], dependencies=[acceso_publico()])
    app.add_api_route("/prueba/proceso", _proceso, methods=["GET"], dependencies=[acceso_publico()])
    return app
