"""Fábrica de uvicorn para B-51: el backend REAL con sus adaptadores REALES, apuntados al runner.

``uvicorn --factory tests.paridad.servidor_api:app_paridad``

Solo cambia la DIRECCIÓN: ``CE_SUPABASE_URL`` exige ``https://<proyecto>.supabase.co`` (``core/config.py:82``), así que
``AlmacenSupabase`` (Storage con el token del usuario) y ``FuncionesSupabase`` se crean aquí con la pasarela local. El
verificador del token es el de producción (modo ``jwks``) con el JWKS de la prueba. Antes de crear nada, las guardas de
B-44 exigen un PostgreSQL local y rechazan producción.
"""

from __future__ import annotations

import os
from typing import Final

from fastapi import FastAPI

from control_entes.core.almacen_supabase import AlmacenSupabase
from control_entes.core.auth_config import ConfigAuth
from control_entes.core.config import Config
from control_entes.core.funciones_supabase import FuncionesSupabase
from control_entes.core.supabase_auth import crear_verificador
from control_entes.main import crear_app
from tests.carga.guardas import CargaNoPermitida, validar_entorno

VAR_PASARELA: Final = "CE_PARIDAD_PASARELA"
CLAVE_PUBLICABLE_FICTICIA: Final = "sb_publishable_paridad_ficticia_0123456789"


def app_paridad() -> FastAPI:
    validar_entorno("local", os.environ, "http://127.0.0.1")
    config = Config.desde_entorno(os.environ)
    auth = ConfigAuth.desde_entorno(os.environ, config)
    if auth.modo != "jwks":
        raise CargaNoPermitida("La comparación exige CE_AUTH_MODO=jwks con el JWKS local de la prueba.")
    pasarela = os.environ[VAR_PASARELA]
    return crear_app(
        config,
        verificador=crear_verificador(auth),
        almacen=AlmacenSupabase(pasarela + "/storage/v1", CLAVE_PUBLICABLE_FICTICIA),
        funciones=FuncionesSupabase(pasarela + "/functions/v1", CLAVE_PUBLICABLE_FICTICIA),
    )
