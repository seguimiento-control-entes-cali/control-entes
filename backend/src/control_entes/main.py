"""Punto de entrada: ``crear_app`` arma la aplicación FastAPI (paso B-02).

Arranque (ver ``backend/README.md`` y ``docs/backend/INSTALACION_SERVIDOR.md``)::

    uvicorn --factory control_entes.main:app_desde_entorno --host 0.0.0.0 --port 8000

Bloque A: sin conexión a ninguna base. El verificador de tokens y el proveedor de perfiles por defecto NIEGAN todo
(``core/sesion.py``); las pruebas inyectan los simulados. B-23: con ``CE_AUTH_MODO=jwks`` (o ``jwks_con_respaldo``) el
arranque crea el verificador real de ``core/supabase_auth.py``; por defecto (``apagado``) sigue negando todo.
"""

from __future__ import annotations

import os
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from control_entes.core.auth_config import VAR_AUTH_MODO, ConfigAuth
from control_entes.core.config import Config, ErrorConfiguracion, version_de_la_app
from control_entes.core.contexto_bd import configurar_verificacion_por_sentencia
from control_entes.core.errores import registrar_manejadores
from control_entes.core.permisos import acceso_publico, guardia_negar_por_defecto, rutas_sin_politica
from control_entes.core.registro import CABECERA_ID, MiddlewareRegistro, configurar_registro
from control_entes.core.sesion import (
    PerfilesVacios,
    ProveedorPerfiles,
    VerificadorRechazaTodo,
    VerificadorToken,
)


class Salud(BaseModel):
    """Respuesta de ``GET /salud``."""

    estado: Literal["ok"]
    version: str


router_salud = APIRouter(tags=["salud"])


@router_salud.get(
    "/salud",
    response_model=Salud,
    summary="El proceso está vivo",
    dependencies=[acceso_publico()],
)
async def salud() -> Salud:
    """Responde si el proceso está vivo. No consulta la base (``/salud/lista`` llega con el bloque B)."""
    return Salud(estado="ok", version=version_de_la_app())


@asynccontextmanager
async def _ciclo_de_vida(app: FastAPI) -> AsyncIterator[None]:
    """Al apagar el servidor, el verificador (si tiene tareas en segundo plano) las detiene."""
    yield
    cerrar = getattr(app.state.verificador, "cerrar", None)
    if cerrar is not None:
        await cerrar()


def crear_app(
    config: Config,
    verificador: VerificadorToken | None = None,
    perfiles: ProveedorPerfiles | None = None,
) -> FastAPI:
    """Crea la aplicación. ``verificador`` y ``perfiles`` solo los inyectan las pruebas (por defecto, niegan todo)."""
    configurar_registro(config.nivel_registro)
    if config.bd_verificar_identidad_por_sentencia and config.entorno == "produccion":
        # Defensa en profundidad: Config.desde_entorno ya lo rechaza, pero una Config armada a mano no pasa por ahí.
        raise RuntimeError("La verificación de identidad por sentencia no se permite en producción")
    # CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA: desde aquí toda transacción de usuario la usa por defecto
    # (core/contexto_bd.py)
    configurar_verificacion_por_sentencia(config.bd_verificar_identidad_por_sentencia)
    visible = config.documentacion_visible
    app = FastAPI(
        title="Control de Entes · backend",
        summary="API del backend de Control de Entes (Alcaldía Distrital de Santiago de Cali).",
        version=version_de_la_app(),
        docs_url="/docs" if visible else None,
        redoc_url=None,
        openapi_url="/openapi.json" if visible else None,
        dependencies=[Depends(guardia_negar_por_defecto)],
        lifespan=_ciclo_de_vida,
    )
    app.state.config = config
    app.state.verificador = verificador or VerificadorRechazaTodo()
    app.state.perfiles = perfiles or PerfilesVacios()

    registrar_manejadores(app)
    # El último que se agrega es el más externo: el registro envuelve a todo (también al CORS y a los errores).
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.origenes_permitidos),
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", CABECERA_ID],
        expose_headers=[CABECERA_ID],
    )
    app.add_middleware(MiddlewareRegistro)

    app.include_router(router_salud)

    sin_regla = rutas_sin_politica(app)
    if sin_regla:  # falla al arrancar, antes de atender a nadie
        raise RuntimeError("Rutas sin regla de acceso declarada: " + ", ".join(sin_regla))
    return app


def _salir_con_problemas(problemas: list[str]) -> SystemExit:
    sys.stderr.write("No se pudo iniciar el backend. Corrija la configuración:\n")
    for problema in problemas:
        sys.stderr.write(f"  - {problema}\n")
    return SystemExit(2)


def _verificador_real(auth: ConfigAuth) -> VerificadorToken | None:
    """``None`` con ``CE_AUTH_MODO=apagado`` (se niega todo). Con otro modo exige PyJWT y cryptography o no arranca."""
    if auth.modo == "apagado":
        return None
    try:
        from control_entes.core.supabase_auth import DependenciaFaltante, crear_verificador
    except ImportError as exc:  # PyJWT no está instalado (hoy es solo de desarrollo: DISENO_BACKEND §14.8)
        raise _salir_con_problemas(
            [f"{VAR_AUTH_MODO}={auth.modo} necesita la biblioteca PyJWT con el extra crypto (pyjwt[crypto])"]
        ) from exc
    try:
        return crear_verificador(auth)
    except DependenciaFaltante as exc:
        raise _salir_con_problemas([str(exc)]) from exc


def app_desde_entorno() -> FastAPI:
    """Fábrica para uvicorn: lee ``CE_*`` del entorno; si la configuración es inválida, explica y sale con código 2."""
    try:
        config = Config.desde_entorno(os.environ)
        auth = ConfigAuth.desde_entorno(os.environ, config)
    except ErrorConfiguracion as exc:
        raise _salir_con_problemas(exc.problemas) from exc
    return crear_app(config, verificador=_verificador_real(auth))
