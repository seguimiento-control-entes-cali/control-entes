"""B-06: la matriz de permisos NIEGA POR DEFECTO y toda ruta declara sus roles."""

from __future__ import annotations

import json
import logging

import pytest
from fastapi import APIRouter, Depends, FastAPI
from fastapi.routing import APIRoute, iter_route_contexts
from fastapi.testclient import TestClient
from starlette.routing import Route

from control_entes.core.config import Config, Entorno
from control_entes.core.permisos import (
    RUTAS_DE_DOCUMENTACION,
    ContextoAcceso,
    Politica,
    acceso_roles,
    describir_permisos,
    politicas_de_ruta,
    rutas_sin_politica,
)
from control_entes.core.registro import FormatoJson
from control_entes.core.sesion import Rol
from control_entes.main import crear_app
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba

ENTORNOS: list[Entorno] = ["desarrollo", "prueba", "produccion"]


def _app_con_sesion_simulada(perfiles: PerfilesSimulados) -> FastAPI:
    return crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)


@pytest.mark.parametrize("entorno", ENTORNOS)
def test_todas_las_rutas_de_la_aplicacion_declaran_sus_roles(entorno: Entorno) -> None:
    """LA prueba de B-06: recorre TODAS las rutas registradas y falla si alguna no declara su acceso."""
    origenes = () if entorno == "produccion" else ("http://localhost:5173",)
    app = crear_app(Config(entorno=entorno, origenes_permitidos=origenes))
    assert rutas_sin_politica(app) == []
    matriz = describir_permisos(app)
    assert ("GET", "/salud", "publico") in matriz
    assert all(acceso != "SIN DECLARAR" for _, _, acceso in matriz)
    contextos = list(iter_route_contexts(app.routes))
    assert contextos  # la prueba no es vacía
    for contexto in contextos:
        if isinstance(contexto.original_route, APIRoute):
            assert politicas_de_ruta(contexto.original_route), f"{contexto.path} no declara roles"
        else:  # solo la documentación de FastAPI, y solo en desarrollo
            assert entorno == "desarrollo", f"{contexto.path} no debería existir en {entorno}"
            assert contexto.path in RUTAS_DE_DOCUMENTACION


def test_la_prueba_detecta_una_ruta_sin_declarar(app: FastAPI) -> None:
    """Prueba de la prueba: la ruta sembrada sin regla (/prueba/sin-regla) tiene que aparecer en el informe."""
    faltan = rutas_sin_politica(app)
    assert len(faltan) == 1
    assert "/prueba/sin-regla" in faltan[0]
    assert ("GET", "/prueba/sin-regla", "SIN DECLARAR") in describir_permisos(app)


def test_una_ruta_sin_declaracion_responde_403_aunque_el_usuario_sea_admin(
    cliente: TestClient, perfiles: PerfilesSimulados
) -> None:
    sub = perfiles.agregar(Rol.ADMIN)
    r = cliente.get("/prueba/sin-regla", headers=cabecera(token_de(sub, "aal2")))
    assert r.status_code == 403
    assert r.json()["codigo"] == "sin_permiso"
    assert "reglas de acceso declaradas" in r.json()["detail"]
    # y sin token, también 403 (se niega antes de mirar al usuario)
    assert cliente.get("/prueba/sin-regla").status_code == 403


def test_la_negativa_se_registra_sin_datos_personales(cliente: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger="control_entes")
    cliente.get("/prueba/sin-regla", headers={"X-Request-ID": "id-denegado-001"})
    formato = FormatoJson()
    denegados = [
        json.loads(formato.format(r)) for r in caplog.records if getattr(r, "datos", {}).get("estado") == 403
    ]
    assert denegados
    assert denegados[0]["evento"] == "acceso_denegado"
    assert denegados[0]["id_peticion"] == "id-denegado-001"
    assert denegados[0]["ruta"] == "/prueba/sin-regla"
    assert set(denegados[0]) >= {"ts", "ruta", "rol", "id_peticion"}


def test_las_rutas_que_no_son_de_la_api_tambien_se_detectan(app: FastAPI) -> None:
    async def suelta(request: object) -> None:  # pragma: no cover - nunca se ejecuta
        return None

    app.router.routes.append(Route("/suelta", suelta))
    assert any("/suelta" in f for f in rutas_sin_politica(app))


def test_declaracion_en_el_router_con_prefijo_cuenta_y_funciona() -> None:
    perfiles = PerfilesSimulados()
    app = _app_con_sesion_simulada(perfiles)
    router = APIRouter(prefix="/api/v1/modulo", dependencies=[acceso_roles(Rol.ADMIN)])

    @router.get("/cosas/{id_}")
    async def cosa(id_: str) -> dict[str, str]:
        return {"id": id_}

    app.include_router(router)
    assert rutas_sin_politica(app) == []
    assert ("GET", "/api/v1/modulo/cosas/{id_}", "roles: admin") in describir_permisos(app)
    with TestClient(app) as c:
        admin = perfiles.agregar(Rol.ADMIN)
        enlace = perfiles.agregar(Rol.ENLACE)
        assert c.get("/api/v1/modulo/cosas/7", headers=cabecera(token_de(admin))).json() == {"id": "7"}
        assert c.get("/api/v1/modulo/cosas/7", headers=cabecera(token_de(enlace))).status_code == 403
        assert c.get("/api/v1/modulo/cosas/7").status_code == 401


def test_una_ruta_incluida_sin_declaracion_responde_403() -> None:
    perfiles = PerfilesSimulados()
    app = _app_con_sesion_simulada(perfiles)
    router = APIRouter(prefix="/api/v1/modulo")

    @router.get("/abierta")
    async def abierta() -> dict[str, str]:
        return {"filtrado": "si"}

    app.include_router(router)
    assert any("/api/v1/modulo/abierta" in f for f in rutas_sin_politica(app))
    with TestClient(app) as c:
        admin = perfiles.agregar(Rol.ADMIN)
        assert c.get("/api/v1/modulo/abierta", headers=cabecera(token_de(admin))).status_code == 403


def test_declarar_solo_en_include_router_no_cuenta_y_se_niega() -> None:
    """Límite documentado: la declaración debe estar en la ruta o en su APIRouter; en include_router no cuenta."""
    perfiles = PerfilesSimulados()
    app = _app_con_sesion_simulada(perfiles)
    router = APIRouter(prefix="/api/v1/otro")

    @router.get("/x")
    async def x() -> dict[str, str]:
        return {}

    app.include_router(router, dependencies=[acceso_roles(Rol.ADMIN)])
    assert any("/api/v1/otro/x" in f for f in rutas_sin_politica(app))
    with TestClient(app) as c:
        admin = perfiles.agregar(Rol.ADMIN)
        assert c.get("/api/v1/otro/x", headers=cabecera(token_de(admin))).status_code == 403


def test_en_produccion_no_hay_documentacion_ni_openapi_publicos() -> None:
    app = crear_app(Config(entorno="produccion", origenes_permitidos=()))
    # ninguna ruta de FastAPI fuera de la matriz
    assert all(isinstance(c.original_route, APIRoute) for c in iter_route_contexts(app.routes))
    with TestClient(app) as c:
        for ruta in ("/docs", "/openapi.json", "/redoc"):
            assert c.get(ruta).status_code == 404


def test_en_desarrollo_la_documentacion_es_la_unica_excepcion_permitida() -> None:
    app = crear_app(config_de_prueba("desarrollo"))
    fuera_de_la_matriz = {
        c.path for c in iter_route_contexts(app.routes) if not isinstance(c.original_route, APIRoute)
    }
    assert fuera_de_la_matriz == {"/openapi.json", "/docs", "/docs/oauth2-redirect"}


def test_acceso_roles_sin_roles_es_un_error_de_programacion() -> None:
    with pytest.raises(ValueError, match="al menos un rol"):
        acceso_roles()


def test_el_arranque_falla_si_se_registra_una_ruta_sin_regla(monkeypatch: pytest.MonkeyPatch) -> None:
    """``crear_app`` revisa sus propias rutas: una ruta sin regla impide arrancar."""
    import control_entes.main as principal

    async def sin_regla() -> dict[str, str]:
        return {}

    router = APIRouter()
    router.add_api_route("/olvidada", sin_regla, methods=["GET"])
    monkeypatch.setattr(principal, "router_salud", router)
    with pytest.raises(RuntimeError, match="olvidada"):
        crear_app(config_de_prueba())


# --- matriz política × rol (con aal2 para que todos tengan rol efectivo) -------------------------------------------

CASOS: list[tuple[str, dict[Rol, int], int]] = [
    # (ruta, código esperado por rol con sesión aal2, código sin sesión)
    ("/prueba/publica", dict.fromkeys(Rol, 200), 200),
    ("/prueba/sesion", dict.fromkeys(Rol, 200), 401),
    ("/prueba/cualquiera", dict.fromkeys(Rol, 200), 401),
    ("/prueba/solo-admin", {**dict.fromkeys(Rol, 403), Rol.ADMIN: 200}, 401),
    (
        "/prueba/supervisores",
        {**dict.fromkeys(Rol, 403), Rol.ADMIN: 200, Rol.ALCALDE: 200, Rol.CONTROL_INTERNO: 200},
        401,
    ),
]


@pytest.mark.parametrize(("ruta", "esperado", "sin_sesion"), CASOS, ids=[c[0] for c in CASOS])
def test_cada_politica_por_cada_rol_y_sin_sesion(
    cliente: TestClient, perfiles: PerfilesSimulados, ruta: str, esperado: dict[Rol, int], sin_sesion: int
) -> None:
    assert cliente.get(ruta).status_code == sin_sesion
    for rol in Rol:
        sub = perfiles.agregar(rol, factor=True)
        r = cliente.get(ruta, headers=cabecera(token_de(sub, "aal2")))
        assert r.status_code == esperado[rol], (ruta, rol, r.text)


def test_el_contexto_llega_a_la_ruta_y_la_politica_se_puede_pedir_como_dependencia() -> None:
    perfiles = PerfilesSimulados()
    app = _app_con_sesion_simulada(perfiles)
    politica = Politica("roles", frozenset({Rol.SECRETARIO}))
    contexto = Depends(politica)

    @app.get("/yo", dependencies=[contexto])
    async def yo(ctx: ContextoAcceso = contexto) -> dict[str, str]:
        assert ctx.rol is not None
        return {"rol": ctx.rol.value}

    with TestClient(app) as c:
        sub = perfiles.agregar(Rol.SECRETARIO)
        assert c.get("/yo", headers=cabecera(token_de(sub))).json() == {"rol": "secretario"}
