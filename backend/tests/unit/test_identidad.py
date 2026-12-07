"""B-24 sin base: casos de uso de ``identidad``, configuración ``CE_BD_URL`` y respuesta sin base (503).

Lo que toca PostgreSQL está en ``tests/integracion/test_identidad_api.py``.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from control_entes.core.config import VAR_BD_URL, Config, ErrorConfiguracion
from control_entes.core.perfiles_bd import PerfilesBd
from control_entes.core.sesion import PerfilesVacios, Rol
from control_entes.main import crear_app
from control_entes.modules.identidad.aplicacion import casos
from control_entes.modules.identidad.dominio.modelos import MENSAJE_ROL_NO_VALIDO, PerfilPropio, RolNoValido
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


class RepoFalso:
    def __init__(self, perfil: PerfilPropio | None) -> None:
        self.perfil = perfil
        self.accesos = 0

    async def perfil_propio(self) -> PerfilPropio | None:
        return self.perfil

    async def registrar_acceso(self) -> None:
        self.accesos += 1


def _perfil(rol: str = "enlace", activo: bool = True) -> PerfilPropio:
    return PerfilPropio(id="x", correo="c@ficticio.test", nombre="N", rol=rol, dependencia_id=3, activo=activo)


async def test_mi_perfil_devuelve_el_perfil_activo() -> None:
    p = _perfil()
    assert await casos.mi_perfil(RepoFalso(p)) == p


async def test_mi_perfil_sin_perfil_o_inactivo_es_none() -> None:
    assert await casos.mi_perfil(RepoFalso(None)) is None
    assert await casos.mi_perfil(RepoFalso(_perfil(activo=False))) is None


@pytest.mark.parametrize("activo", [True, False])
async def test_rol_desconocido_es_error_antes_de_mirar_si_esta_activo(activo: bool) -> None:
    """Paridad: ``aPerfil`` rechaza el rol antes de que ``miPerfil`` mire ``activo`` (supabase/index.ts:64-66, :284)."""
    with pytest.raises(RolNoValido, match=MENSAJE_ROL_NO_VALIDO):
        await casos.mi_perfil(RepoFalso(_perfil(rol="superusuario", activo=activo)))


async def test_registrar_acceso_llama_al_repositorio() -> None:
    repo = RepoFalso(None)
    await casos.registrar_acceso(repo)
    assert repo.accesos == 1


# --- configuración ---------------------------------------------------------------------------------------------------


def _entorno(**extra: str) -> dict[str, str]:
    return {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test", **extra}


def test_ce_bd_url_es_opcional_y_se_valida_sin_mostrar_su_valor() -> None:
    assert Config.desde_entorno(_entorno()).bd_url == ""
    url = "postgresql://ce_app:clave-ficticia@127.0.0.1:54329/ce"
    config = Config.desde_entorno(_entorno(**{VAR_BD_URL: url}))
    assert config.bd_url == url
    assert "clave-ficticia" not in repr(config)  # la contraseña nunca se imprime
    with pytest.raises(ErrorConfiguracion) as error:
        Config.desde_entorno(_entorno(**{VAR_BD_URL: "mysql://otro-motor-ficticio"}))
    assert VAR_BD_URL in str(error.value)
    assert "otro-motor-ficticio" not in str(error.value)


def test_sin_base_los_perfiles_por_defecto_no_conocen_a_nadie_y_con_base_se_leen_de_la_base() -> None:
    assert isinstance(crear_app(config_de_prueba()).state.perfiles, PerfilesVacios)
    con_url = Config(entorno="prueba", origenes_permitidos=(), bd_url="postgresql://ce_app@127.0.0.1:1/x")
    assert isinstance(crear_app(con_url).state.perfiles, PerfilesBd)


# --- sin base: 503, no 500 ni datos -------------------------------------------------------------------------------


def test_sin_base_las_rutas_de_identidad_responden_503() -> None:
    perfiles = PerfilesSimulados()
    sub = perfiles.agregar(Rol.ENLACE)
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    with TestClient(app) as cliente:
        for metodo, ruta in (("GET", "/api/v1/identidad/yo"), ("POST", "/api/v1/identidad/acceso")):
            r = cliente.request(metodo, ruta, headers=cabecera(token_de(sub)))
            assert r.status_code == 503, (ruta, r.text)
            assert r.json()["codigo"] == "red"
            assert r.headers["retry-after"] == "5"


def test_sin_token_las_rutas_de_identidad_responden_401() -> None:
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=PerfilesSimulados())
    with TestClient(app) as cliente:
        assert cliente.get("/api/v1/identidad/yo").status_code == 401
        assert cliente.post("/api/v1/identidad/acceso").status_code == 401


def test_perfiles_bd_sin_pool_responde_503_en_las_rutas_con_rol() -> None:
    """Con ``CE_BD_URL`` pero sin pool abierto (no se usa el ciclo de vida aquí) la matriz no puede leer el perfil."""
    con_url = Config(entorno="prueba", origenes_permitidos=(), bd_url="postgresql://ce_app@127.0.0.1:1/x")
    app = crear_app(con_url, verificador=VerificadorSimulado())
    cliente = TestClient(app)  # sin «with»: no corre el arranque (no hay base a la que conectarse)
    r = cliente.post("/api/v1/identidad/acceso", headers=cabecera(token_de("00000000-0000-4000-8000-000000000001")))
    assert r.status_code == 503
