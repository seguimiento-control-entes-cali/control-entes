"""B-26: matriz endpoint × rol, SIN base (corre en todo equipo y en Actions sin PostgreSQL).

1. La tabla ``matriz_esperada.MATRIZ`` cubre EXACTAMENTE las rutas registradas (ni una más ni una menos) y la política
   declarada de cada una coincide: una ruta nueva o un cambio de política hace fallar esta prueba hasta que se revisa la
   tabla a propósito.
2. Para cada ruta × perfil, el FILTRO del backend responde lo esperado. Sin base, una petición que pasa el filtro y
   necesita la base recibe 503 (``codigo`` ``red``): prueba de que pasó y de que no se inventa una respuesta. Los mismos
   perfiles contra PostgreSQL: ``tests/integracion/test_matriz_endpoint_rol_bd.py``.
"""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from control_entes.core.config import Config
from control_entes.core.permisos import describir_permisos
from control_entes.core.sesion import Aal, Rol
from control_entes.main import crear_app
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba
from tests.permisos.matriz_esperada import MATRIZ, PERFILES, FilaMatriz, Perfil

TOKEN_INVALIDO = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.firma-falsa"


def cabeceras_simuladas(perfiles: PerfilesSimulados) -> dict[Perfil, dict[str, str]]:
    """Un token por perfil, con perfiles en memoria (rol, activo, factor) que imitan las cuentas de la base."""

    def de(rol: Rol, aal: Aal = "aal2", *, activo: bool = True, factor: bool = False) -> dict[str, str]:
        return cabecera(token_de(perfiles.agregar(rol, activo=activo, factor=factor), aal))

    return {
        "sin_sesion": {},
        "token_invalido": cabecera(TOKEN_INVALIDO),
        "admin": de(Rol.ADMIN),
        "admin_sin_aal2": de(Rol.ADMIN, "aal1"),
        "alcalde": de(Rol.ALCALDE, factor=True),
        "alcalde_sin_aal2_con_factor": de(Rol.ALCALDE, "aal1", factor=True),
        "secretario": de(Rol.SECRETARIO),
        "enlace": de(Rol.ENLACE),
        "control_interno": de(Rol.CONTROL_INTERNO, factor=True),
        "inactivo": de(Rol.SECRETARIO, activo=False),
    }


def esperado_sin_base(fila: FilaMatriz, perfil: Perfil) -> int:
    """Lo que no es un rechazo del filtro (401/403) necesita la base o el almacén: sin ellos, 503."""
    codigo = fila.esperado[perfil]
    return 503 if fila.usa_base and codigo not in (401, 403) else codigo


def codigo_de_error_esperado(estado: int, perfil: Perfil) -> str | None:
    if estado == 401:
        return "credenciales"
    if estado == 403:
        return "cuenta_inactiva" if perfil == "inactivo" else "sin_permiso"
    if estado == 404:
        return "no_encontrado"
    if estado == 422:
        return "datos_invalidos"
    if estado == 503:
        return "red"
    return None


@pytest.mark.parametrize("entorno", ["desarrollo", "prueba", "produccion"])
def test_la_tabla_cubre_exactamente_las_rutas_registradas_con_su_politica(entorno: str) -> None:
    origenes = () if entorno == "produccion" else ("http://localhost:5173",)
    app = crear_app(Config(entorno=entorno, origenes_permitidos=origenes))  # type: ignore[arg-type]
    registradas = {(m, r, a) for m, r, a in describir_permisos(app) if r not in ("/openapi.json", "/docs")}
    assert registradas == {(f.metodo, f.ruta, f.politica) for f in MATRIZ}


def test_cada_fila_tiene_todos_los_perfiles() -> None:
    for fila in MATRIZ:
        assert set(fila.esperado) == set(PERFILES), fila.ruta


@pytest.mark.parametrize("fila", MATRIZ, ids=lambda f: f"{f.metodo} {f.ruta}")
def test_el_filtro_del_backend_responde_lo_esperado_para_cada_perfil(fila: FilaMatriz) -> None:
    perfiles = PerfilesSimulados()
    cabeceras = cabeceras_simuladas(perfiles)
    app: FastAPI = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    diferencias: list[str] = []
    with TestClient(app) as cliente:
        for perfil in PERFILES:
            r = cliente.request(
                fila.metodo, fila.url, headers={**fila.cabeceras, **cabeceras[perfil]}, **fila.argumentos()
            )
            esperado = esperado_sin_base(fila, perfil)
            codigo = codigo_de_error_esperado(esperado, perfil)
            obtenido = r.json().get("codigo") if r.status_code >= 400 else None
            if r.status_code != esperado or obtenido != codigo:
                diferencias.append(f"{perfil}: esperaba {esperado}/{codigo}, obtuvo {r.status_code}/{obtenido}")
    assert diferencias == [], f"{fila.metodo} {fila.ruta}: " + "; ".join(diferencias)
