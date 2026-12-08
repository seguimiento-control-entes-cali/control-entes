"""B-24 de punta a punta contra PostgreSQL de PRUEBA: petición HTTP → matriz de permisos (perfil leído de la base) →
caso de uso → ``contexto_de_usuario`` (rol ``ce_app`` cambiado a ``authenticated``) → RLS.

Contrato: ``RepositorioIdentidad`` (``frontend/src/datos/contratos/index.ts:97-101``). Datos: las cuentas ficticias de
``preparar_bd.CUENTAS_FICTICIAS`` (alcalde y control interno con factor verificado). Lista blanca de SQL ENCENDIDA.
"""

from __future__ import annotations

import asyncpg
import httpx2
import pytest

from control_entes.core.sesion import Aal
from tests.ayudas import cabecera, token_de
from tests.integracion.preparar_bd import BaseDePrueba

pytestmark = pytest.mark.anyio

YO = "/api/v1/identidad/yo"
ACCESO = "/api/v1/identidad/acceso"
CORREO = {
    "admin": "admin.ficticio@ficticio.test",
    "secA": "seca.ficticio@ficticio.test",
    "enlA": "enla.ficticio@ficticio.test",
    "ci": "ci.ficticio@ficticio.test",
}


def _h(base: BaseDePrueba, clave: str, aal: Aal = "aal2") -> dict[str, str]:
    return cabecera(token_de(base.cuentas[clave].id, aal))


async def _accesos_de(con: asyncpg.Connection[asyncpg.Record], usuario: str) -> int:
    return int(await con.fetchval("select count(*) from public.accesos where user_id = $1::uuid", usuario))


@pytest.mark.parametrize("clave", ["admin", "secA", "enlA", "ci"])
async def test_yo_devuelve_el_perfil_propio_con_los_nombres_del_contrato(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, clave: str
) -> None:
    cuenta = base.cuentas[clave]
    r = await cliente_api.get(YO, headers=_h(base, clave))
    assert r.status_code == 200, r.text
    assert r.json() == {
        "id": cuenta.id,
        "correo": CORREO[clave],
        "nombre": CORREO[clave].split("@")[0],  # handle_new_user: split_part(email, '@', 1) (01_schema.sql:62)
        "rol": cuenta.rol,
        "dependenciaId": cuenta.dependencia_id,
        "activo": True,
    }


async def test_yo_de_una_cuenta_inactiva_es_null(cliente_api: httpx2.AsyncClient, base: BaseDePrueba) -> None:
    r = await cliente_api.get(YO, headers=_h(base, "inactivo"))
    assert r.status_code == 200
    assert r.json() is None


async def test_yo_de_un_usuario_sin_perfil_es_null(cliente_api: httpx2.AsyncClient) -> None:
    r = await cliente_api.get(YO, headers=cabecera(token_de("00000000-0000-4000-8000-0000000000ff")))
    assert r.status_code == 200
    assert r.json() is None


async def test_yo_del_admin_sin_codigo_devuelve_su_perfil_para_que_la_app_le_pida_activarlo(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba
) -> None:
    """Sesión válida basta (política ``sesion``); la base solo le deja ver su propio perfil (profiles_read)."""
    r = await cliente_api.get(YO, headers=_h(base, "admin", "aal1"))
    assert r.status_code == 200
    assert r.json()["id"] == base.cuentas["admin"].id


async def test_yo_de_un_supervisor_nunca_trae_otro_perfil(cliente_api: httpx2.AsyncClient, base: BaseDePrueba) -> None:
    """El admin ve TODOS los perfiles por RLS; el filtro ``p.id = auth.uid()`` garantiza que solo recibe el suyo."""
    for clave in ("admin", "ci"):
        r = await cliente_api.get(YO, headers=_h(base, clave))
        assert r.json()["id"] == base.cuentas[clave].id


@pytest.mark.parametrize("clave", ["admin", "alcalde", "ci", "secA", "enlA", "secB"])
async def test_acceso_deja_una_fila_con_el_usuario_real(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], clave: str
) -> None:
    usuario = base.cuentas[clave].id
    antes = await _accesos_de(conexion_admin, usuario)
    total_antes = int(await conexion_admin.fetchval("select count(*) from public.accesos"))
    r = await cliente_api.post(ACCESO, headers=_h(base, clave))
    assert r.status_code == 204, r.text
    assert r.content == b""
    assert await _accesos_de(conexion_admin, usuario) == antes + 1
    assert int(await conexion_admin.fetchval("select count(*) from public.accesos")) == total_antes + 1


@pytest.mark.parametrize(
    ("clave", "aal", "estado", "codigo"),
    [
        ("inactivo", "aal2", 403, "cuenta_inactiva"),
        ("admin", "aal1", 403, "sin_permiso"),  # script 27: admin sin código no tiene rol
        ("alcalde", "aal1", 403, "sin_permiso"),  # tiene factor verificado: sin código no tiene rol
        ("ci", "aal1", 403, "sin_permiso"),
    ],
)
async def test_acceso_sin_rol_efectivo_no_deja_fila(
    cliente_api: httpx2.AsyncClient,
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    clave: str,
    aal: Aal,
    estado: int,
    codigo: str,
) -> None:
    total = int(await conexion_admin.fetchval("select count(*) from public.accesos"))
    r = await cliente_api.post(ACCESO, headers=_h(base, clave, aal))
    assert (r.status_code, r.json()["codigo"]) == (estado, codigo)
    assert int(await conexion_admin.fetchval("select count(*) from public.accesos")) == total


async def test_acceso_sin_perfil_no_deja_fila(
    cliente_api: httpx2.AsyncClient, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    total = int(await conexion_admin.fetchval("select count(*) from public.accesos"))
    r = await cliente_api.post(ACCESO, headers=cabecera(token_de("00000000-0000-4000-8000-0000000000fe")))
    assert r.status_code == 403
    assert int(await conexion_admin.fetchval("select count(*) from public.accesos")) == total


async def test_sin_token_401_y_la_base_no_se_toca(
    cliente_api: httpx2.AsyncClient, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    total = int(await conexion_admin.fetchval("select count(*) from public.accesos"))
    assert (await cliente_api.get(YO)).status_code == 401
    assert (await cliente_api.post(ACCESO)).status_code == 401
    assert int(await conexion_admin.fetchval("select count(*) from public.accesos")) == total


async def test_la_auditoria_sigue_integra_tras_las_peticiones(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    from tests.integracion.preparar_bd import verificar_cadena_como_admin

    await cliente_api.post(ACCESO, headers=_h(base, "secA"))
    resultado = await verificar_cadena_como_admin(conexion_admin, base.cuentas["admin"].id)
    assert resultado["ok"] is True


async def test_si_python_y_la_base_discrepan_en_el_rol_se_niega(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, monkeypatch: pytest.MonkeyPatch
) -> None:
    """``core/perfiles_bd.py`` compara la regla de Python con ``current_rol()``; ante una diferencia manda la base y se
    niega (aquí se simula una regla de Python equivocada que daría «admin» a todos)."""
    from control_entes.core import perfiles_bd
    from control_entes.core.sesion import Rol

    monkeypatch.setattr(perfiles_bd, "rol_efectivo", lambda perfil, aal: Rol.ADMIN)
    r = await cliente_api.post(ACCESO, headers=_h(base, "secA"))
    assert r.status_code == 403
    assert r.json()["codigo"] == "sin_permiso"
