"""B-07: sesión simulada (tokens ficticios firmados en la prueba) con ``sub``, ``aal`` y vencimiento."""

from __future__ import annotations

import asyncio
import secrets
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from control_entes.core.sesion import (
    Perfil,
    Rol,
    TokenInvalido,
    TokenVencido,
    VerificadorRechazaTodo,
    rol_efectivo,
    sesion_desde_claims,
)
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, firmar_token, token_de

RUTA = "/prueba/cualquiera"  # exige token válido y rol efectivo


# --- las tres pruebas que pide el plan -------------------------------------------------------------------------------


def test_sin_token_401(cliente: TestClient) -> None:
    r = cliente.get(RUTA)
    assert r.status_code == 401
    assert r.json()["codigo"] == "credenciales"
    assert r.headers["www-authenticate"] == "Bearer"


def test_token_vencido_401(cliente: TestClient, perfiles: PerfilesSimulados) -> None:
    sub = perfiles.agregar(Rol.ENLACE)
    r = cliente.get(RUTA, headers=cabecera(token_de(sub, vence_en=-5)))
    assert r.status_code == 401
    assert "venció" in r.json()["detail"]
    # el mismo usuario con un token vigente sí entra
    assert cliente.get(RUTA, headers=cabecera(token_de(sub))).status_code == 200


def test_admin_sin_aal2_no_tiene_rol(cliente: TestClient, perfiles: PerfilesSimulados) -> None:
    """Regla de supabase/27_admin_exige_codigo.sql:30-39: admin sin aal2 = sin rol."""
    sub = perfiles.agregar(Rol.ADMIN)
    r = cliente.get(RUTA, headers=cabecera(token_de(sub, "aal1")))
    assert r.status_code == 403
    assert r.json()["codigo"] == "sin_permiso"
    assert "dos pasos" in r.json()["detail"]
    assert cliente.get(RUTA, headers=cabecera(token_de(sub, "aal2"))).status_code == 200


# --- el resto de la regla ---------------------------------------------------------------------------------------------


def test_token_sin_aal_se_trata_como_aal1(cliente: TestClient, perfiles: PerfilesSimulados) -> None:
    sub = perfiles.agregar(Rol.ADMIN)
    assert cliente.get(RUTA, headers=cabecera(firmar_token(sub=sub, aal=None))).status_code == 403


def test_alcalde_y_control_interno_necesitan_aal2_solo_si_tienen_factor_verificado(
    cliente: TestClient, perfiles: PerfilesSimulados
) -> None:
    for rol in (Rol.ALCALDE, Rol.CONTROL_INTERNO):
        sin_factor = perfiles.agregar(rol, factor=False)
        con_factor = perfiles.agregar(rol, factor=True)
        assert cliente.get(RUTA, headers=cabecera(token_de(sin_factor, "aal1"))).status_code == 200
        assert cliente.get(RUTA, headers=cabecera(token_de(con_factor, "aal1"))).status_code == 403
        assert cliente.get(RUTA, headers=cabecera(token_de(con_factor, "aal2"))).status_code == 200


@pytest.mark.parametrize("rol", [Rol.SECRETARIO, Rol.ENLACE])
def test_secretario_y_enlace_entran_con_aal1(cliente: TestClient, perfiles: PerfilesSimulados, rol: Rol) -> None:
    sub = perfiles.agregar(rol, factor=True)
    assert cliente.get(RUTA, headers=cabecera(token_de(sub, "aal1"))).status_code == 200


def test_cuenta_inactiva_403(cliente: TestClient, perfiles: PerfilesSimulados) -> None:
    sub = perfiles.agregar(Rol.ENLACE, activo=False)
    r = cliente.get(RUTA, headers=cabecera(token_de(sub)))
    assert r.status_code == 403
    assert r.json()["codigo"] == "cuenta_inactiva"


def test_token_valido_pero_sin_perfil_403(cliente: TestClient) -> None:
    r = cliente.get(RUTA, headers=cabecera(firmar_token()))  # usuario que no existe en el proveedor de perfiles
    assert r.status_code == 403
    assert r.json()["codigo"] == "sin_permiso"


def test_el_rol_del_token_se_ignora(cliente: TestClient, perfiles: PerfilesSimulados) -> None:
    """El rol sale del perfil, nunca del token (DISENO §3.2): un token que se declara admin no sirve."""
    sub = perfiles.agregar(Rol.ENLACE)
    falso = firmar_token(sub=sub, aal="aal2", extra={"role": "admin", "rol": "admin", "app_metadata": {"rol": "admin"}})
    assert cliente.get("/prueba/solo-admin", headers=cabecera(falso)).status_code == 403
    assert cliente.get(RUTA, headers=cabecera(falso)).status_code == 200  # entra, pero como enlace


def test_firma_invalida_401(cliente: TestClient, perfiles: PerfilesSimulados) -> None:
    sub = perfiles.agregar(Rol.ADMIN)
    r = cliente.get(RUTA, headers=cabecera(firmar_token(secrets.token_bytes(32), sub=sub, aal="aal2")))
    assert r.status_code == 401
    assert r.json()["detail"] == "El token de acceso no es válido."


def test_token_sin_firma_alg_none_401(cliente: TestClient, perfiles: PerfilesSimulados) -> None:
    sub = perfiles.agregar(Rol.ADMIN)
    assert cliente.get(RUTA, headers=cabecera(firmar_token(sub=sub, aal="aal2", algoritmo="none"))).status_code == 401


@pytest.mark.parametrize("basura", ["", "no-es-un-jwt", "a.b.c", "Bearer", "Basic abc"])
def test_cabecera_mal_formada_401(cliente: TestClient, basura: str) -> None:
    assert cliente.get(RUTA, headers={"Authorization": basura}).status_code == 401


def test_cabecera_con_esquema_en_minusculas(cliente: TestClient, perfiles: PerfilesSimulados) -> None:
    sub = perfiles.agregar(Rol.ENLACE)
    r = cliente.get(RUTA, headers={"Authorization": f"bearer {token_de(sub)}"})
    assert r.status_code == 200


def test_sub_que_no_es_uuid_401(cliente: TestClient) -> None:
    assert cliente.get(RUTA, headers=cabecera(firmar_token(sub="administrador"))).status_code == 401


def test_la_aplicacion_sin_verificador_configurado_niega_todo() -> None:
    from control_entes.core.config import Config
    from control_entes.main import crear_app
    from tests.ayudas import agregar_rutas_de_prueba

    app = crear_app(Config(entorno="prueba", origenes_permitidos=()))
    agregar_rutas_de_prueba(app)
    with TestClient(app) as c:
        assert c.get(RUTA, headers=cabecera(firmar_token())).status_code == 401
        assert c.get("/prueba/sesion", headers=cabecera(firmar_token())).status_code == 401
        assert c.get("/prueba/publica").status_code == 200


# --- unidades -------------------------------------------------------------------------------------------------------


def test_sesion_desde_claims_valida_y_normaliza() -> None:
    sub = str(uuid.uuid4())
    ahora = datetime(2026, 12, 2, 12, 0, tzinfo=UTC)
    s = sesion_desde_claims(
        {"sub": sub.upper(), "exp": (ahora + timedelta(minutes=5)).timestamp(), "aal": "aal2", "email": "x@y.z"}, ahora
    )
    assert s.sub == sub
    assert s.aal == "aal2"
    assert s.vence == ahora + timedelta(minutes=5)
    assert s.claims["email"] == "x@y.z"  # la carga completa se conserva (V-05)...
    assert "x@y.z" not in repr(s)  # ...pero no se imprime


@pytest.mark.parametrize(
    "claims",
    [
        {},
        {"sub": 5, "exp": 9999999999},
        {"sub": "no-uuid", "exp": 9999999999},
        {"sub": str(uuid.uuid4())},
        {"sub": str(uuid.uuid4()), "exp": "mañana"},
        {"sub": str(uuid.uuid4()), "exp": True},
        {"sub": str(uuid.uuid4()), "exp": 1e20},  # fuera de rango: antes daba 500 (hallazgo del validador)
        {"sub": str(uuid.uuid4()), "exp": float("nan")},
        {"sub": str(uuid.uuid4()), "exp": float("inf")},
    ],
)
def test_sesion_desde_claims_rechaza_datos_incompletos(claims: dict[str, object]) -> None:
    with pytest.raises(TokenInvalido):
        sesion_desde_claims(claims)


def test_sesion_desde_claims_vencido_es_token_vencido() -> None:
    ahora = datetime(2026, 12, 2, tzinfo=UTC)
    claims = {"sub": str(uuid.uuid4()), "exp": ahora.timestamp()}  # vence justo ahora: ya no sirve
    with pytest.raises(TokenVencido):
        sesion_desde_claims(claims, ahora)


def test_aal_desconocido_se_trata_como_aal1() -> None:
    s = sesion_desde_claims({"sub": str(uuid.uuid4()), "exp": 9999999999, "aal": "aal9"})
    assert s.aal == "aal1"


def test_verificadores_simulado_y_por_defecto() -> None:
    sub = str(uuid.uuid4())
    assert asyncio.run(VerificadorSimulado().verificar(token_de(sub, "aal2"))).sub == sub
    with pytest.raises(TokenInvalido):
        asyncio.run(VerificadorRechazaTodo().verificar(token_de(sub)))


@pytest.mark.parametrize(
    ("rol", "aal", "factor", "activo", "esperado"),
    [
        (Rol.ADMIN, "aal2", False, True, Rol.ADMIN),
        (Rol.ADMIN, "aal1", False, True, None),
        (Rol.ADMIN, "aal1", True, True, None),
        (Rol.ADMIN, "aal2", True, False, None),
        (Rol.ALCALDE, "aal1", False, True, Rol.ALCALDE),
        (Rol.ALCALDE, "aal1", True, True, None),
        (Rol.ALCALDE, "aal2", True, True, Rol.ALCALDE),
        (Rol.CONTROL_INTERNO, "aal1", True, True, None),
        (Rol.CONTROL_INTERNO, "aal1", False, True, Rol.CONTROL_INTERNO),
        (Rol.CONTROL_INTERNO, "aal2", True, True, Rol.CONTROL_INTERNO),
        (Rol.SECRETARIO, "aal1", True, True, Rol.SECRETARIO),
        (Rol.ENLACE, "aal1", True, True, Rol.ENLACE),
        (Rol.ENLACE, "aal1", False, False, None),
    ],
)
def test_rol_efectivo(rol: Rol, aal: str, factor: bool, activo: bool, esperado: Rol | None) -> None:
    perfil = Perfil(rol=rol, activo=activo, tiene_factor_verificado=factor)
    assert rol_efectivo(perfil, "aal2" if aal == "aal2" else "aal1") is esperado


def test_los_cinco_roles_son_los_del_check_de_la_base() -> None:
    """Los roles de la base: supabase/01_schema.sql:49-50 (check rol in (...))."""
    import re

    from tests.conftest import RAIZ_REPOSITORIO

    sql = (RAIZ_REPOSITORIO / "supabase" / "01_schema.sql").read_text(encoding="utf-8")
    m = re.search(r"check \(rol in \(([^)]*)\)\)", sql)
    assert m, "no se encontró el check de roles en 01_schema.sql"
    assert set(re.findall(r"'([a-z_]+)'", m.group(1))) == {r.value for r in Rol}
