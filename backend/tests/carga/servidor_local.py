"""Fábrica de uvicorn para la PARTE 2 de B-44 (base desechable): el backend REAL con dos piezas de prueba.

``uvicorn --factory tests.carga.servidor_local:app_carga_local``

* Verificador: el REAL (``core/supabase_auth.py``, modo ``jwks``) con el JWKS local de la prueba
  (``tests/carga/sesiones.py``).
* Almacén de archivos: ``tests/integracion/storage_en_base_local.StorageEnBaseLocal`` sobre la base desechable (las
  políticas RLS reales de ``storage.objects``; los bytes en memoria). Así el cierre de un requerimiento (que exige PDF)
  se puede medir. Su costo NO representa a Supabase Storage (abre una conexión de administrador por operación).

La parte 1 (``control-entes-prueba``) NO usa esta fábrica: corre ``control_entes.main:app_desde_entorno`` tal cual.
Antes de crear nada, ``tests/carga/guardas.validar_entorno("local", …)`` exige un servidor PostgreSQL local y rechaza
``CE_ENTORNO=produccion`` o cualquier ``CE_*`` que nombre el proyecto de producción.
"""

from __future__ import annotations

import os
from typing import Final

from fastapi import FastAPI

from control_entes.core.auth_config import ConfigAuth
from control_entes.core.config import Config
from control_entes.core.supabase_auth import crear_verificador
from control_entes.main import crear_app
from tests.carga.guardas import CargaNoPermitida, validar_entorno
from tests.integracion.storage_en_base_local import StorageEnBaseLocal

VAR_URL_ADMIN_BD: Final = "CE_CARGA_URL_ADMIN_BD"


def app_carga_local() -> FastAPI:
    validar_entorno("local", os.environ, "http://127.0.0.1")
    url_admin = os.environ.get(VAR_URL_ADMIN_BD, "")
    validar_entorno("local", {"CE_PG_ADMIN_URL": url_admin}, "http://127.0.0.1")
    config = Config.desde_entorno(os.environ)
    auth = ConfigAuth.desde_entorno(os.environ, config)
    if auth.modo != "jwks":
        raise CargaNoPermitida("La parte 2 exige CE_AUTH_MODO=jwks con el JWKS local de la prueba.")
    return crear_app(config, verificador=crear_verificador(auth), almacen=StorageEnBaseLocal(url_admin))
