"""B-38 de punta a punta contra PostgreSQL de PRUEBA: cada rol recibe el celular como lo decidió Erika (C0, 5-dic-2026)
y el asunto como hoy (paridad; P-09 sin decidir). Lista blanca de SQL ENCENDIDA en las rutas.

* Paridad con la BASE: ``shared/enmascarado.ocultar_celular`` da lo mismo que ``public.ocultar_celular`` del script 41
  (``supabase/41_auditoria_oculta_celular.sql:78-83``), instalado por ``00_instalar_todo.sql``.
* Directorio, dependencias y bitácora de notificaciones: admin, alcalde y control interno ven el número completo;
  secretario y enlace (de su dependencia), los últimos 4 dígitos; la dependencia B no ve la fila de la A.
* La base sigue guardando el número completo (el enmascarado es solo de la respuesta).
* Histórico y requerimientos: el asunto llega completo a cada rol que ve la fila (igual que hoy).
"""

from __future__ import annotations

import secrets

import asyncpg
import httpx2
import pytest

from control_entes.core.sesion import Aal
from control_entes.shared.enmascarado import ocultar_celular, ocultar_datos_personales
from tests.ayudas import cabecera, token_de
from tests.integracion.preparar_bd import BaseDePrueba

pytestmark = pytest.mark.anyio

LECTORES_A = ("admin", "alcalde", "ci", "secA", "enlA")


def _h(base: BaseDePrueba, clave: str, aal: Aal = "aal2") -> dict[str, str]:
    return cabecera(token_de(base.cuentas[clave].id, aal))


def _esperado(base: BaseDePrueba, clave: str, numero: str) -> str:
    # Decisión C0 escrita a mano (no se lee del código: una mutación de la lista de roles debe hacer fallar esto).
    completo = base.cuentas[clave].rol in ("admin", "alcalde", "control_interno")
    return numero if completo else "********" + numero[-4:]


async def _celular_libre(con: asyncpg.Connection[asyncpg.Record]) -> str:
    """57 + 10 dígitos que no estén en el directorio (índice único ``ux_directorio_telefono``)."""
    while True:
        numero = "57300" + "".join(secrets.choice("0123456789") for _ in range(7))
        if not await con.fetchval("select exists (select 1 from public.directorio where telefono = $1)", numero):
            return numero


@pytest.mark.parametrize(
    "valor",
    [None, "", "1", "123", "1234", "12345", "573001112233", "300 111 2233", "ñandú😀12", "+57 (300) 111-22-33"],
)
async def test_ocultar_celular_igual_a_la_funcion_del_script_41(
    conexion_admin: asyncpg.Connection[asyncpg.Record], valor: str | None
) -> None:
    assert await conexion_admin.fetchval("select public.ocultar_celular($1::text)", valor) == ocultar_celular(valor)


async def test_directorio_cada_rol_ve_el_celular_segun_la_decision_c0(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    nombre_a = str(
        await conexion_admin.fetchval(
            "select nombre from public.dependencias where id = $1", base.cuentas["secA"].dependencia_id
        )
    )
    cargo = f"Cargo ficticio B-38 {secrets.token_hex(4)}"
    numero = await _celular_libre(conexion_admin)
    r = await cliente_api.put(
        "/api/v1/directorio/responsables",
        headers=_h(base, "admin"),
        json={
            "organismo": nombre_a,
            "cargo": cargo,
            "nombre": "Persona Ficticia Ocho",
            "telefono": numero,
            "correo": "",
        },
    )
    assert r.status_code == 204, r.text
    # La base guarda el número completo: el enmascarado es solo de la respuesta.
    assert await conexion_admin.fetchval("select telefono from public.directorio where cargo = $1", cargo) == numero
    for clave in LECTORES_A:
        r = await cliente_api.get("/api/v1/directorio/responsables", headers=_h(base, clave))
        assert r.status_code == 200, r.text
        fila = next(x for x in r.json() if x["cargo"] == cargo)
        assert fila["telefono"] == _esperado(base, clave, numero), clave
    r = await cliente_api.get("/api/v1/directorio/responsables", headers=_h(base, "secB"))
    assert all(x["cargo"] != cargo for x in r.json())


async def test_dependencias_cada_rol_ve_el_celular_segun_la_decision_c0(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    numero = "57" + "300" + "".join(secrets.choice("0123456789") for _ in range(7))
    nombre = f"Dependencia ficticia B-38 {secrets.token_hex(4)}"
    r = await cliente_api.post(
        "/api/v1/catalogos/dependencias",
        headers=_h(base, "admin"),
        json={"nombre": nombre, "secretarioNombre": "", "correo": "", "telefono": numero, "activo": True},
    )
    assert r.status_code == 201, r.text
    assert await conexion_admin.fetchval("select telefono from public.dependencias where nombre = $1", nombre) == numero
    for clave in (*LECTORES_A, "secB"):
        r = await cliente_api.get("/api/v1/catalogos/dependencias", headers=_h(base, clave))
        assert r.status_code == 200, r.text
        fila = next(x for x in r.json() if x["nombre"] == nombre)
        assert fila["telefono"] == _esperado(base, clave, numero), clave


async def test_notificaciones_cada_rol_ve_el_celular_segun_la_decision_c0(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    nombre_a = str(
        await conexion_admin.fetchval(
            "select nombre from public.dependencias where id = $1", base.cuentas["secA"].dependencia_id
        )
    )
    numero = "573009998877"
    mensaje = f"PRUEBA B-38 {secrets.token_hex(6)}"
    r = await cliente_api.post(
        "/api/v1/actividad/notificaciones",
        headers=_h(base, "ci"),
        json={"org": nombre_a, "n": 1, "nombre": "Persona Ficticia", "tel": numero, "mensaje": mensaje},
    )
    assert r.status_code == 204, r.text
    assert (
        await conexion_admin.fetchval("select telefono from public.notificaciones where mensaje = $1", mensaje)
        == numero
    )
    for clave in LECTORES_A:
        r = await cliente_api.get("/api/v1/actividad/notificaciones", headers=_h(base, clave))
        assert r.status_code == 200, r.text
        fila = next(x for x in r.json() if x["mensaje"] == mensaje)
        assert fila["tel"] == _esperado(base, clave, numero), clave
    r = await cliente_api.get("/api/v1/actividad/notificaciones", headers=_h(base, "secB"))
    assert all(x["mensaje"] != mensaje for x in r.json())


async def test_el_asunto_llega_completo_a_cada_rol_como_hoy(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Paridad (P-09 sin decidir): un asunto CON datos personales ficticios llega completo a cada rol que ve la fila
    (supervisión y la dependencia A), no oculto; la dependencia B no lo ve (``req_read``, ``01_schema.sql:354-357``)."""
    asunto = "Queja del peticionario Juan Ficticio Pérez, C.C. 1.234.567 " + secrets.token_hex(4)
    assert ocultar_datos_personales(asunto) != asunto  # si se ocultara, la prueba lo notaría
    ente = int(await conexion_admin.fetchval("select min(id) from public.entes"))
    r = await cliente_api.post(
        "/api/v1/requerimientos",
        headers=_h(base, "admin"),
        json={
            "radicado": f"2026EE{secrets.randbelow(10**9):09d}",
            "vigencia": 2026,
            "ente_id": ente,
            "dependencia_id": base.cuentas["secA"].dependencia_id,
            "asunto": asunto,
            "fecha_radicacion": "2026-10-01",
            "fecha_limite": "2026-10-22",
        },
    )
    assert r.status_code == 201, r.text
    for clave in LECTORES_A:
        r = await cliente_api.get("/api/v1/requerimientos", params={"vigencia": 2026}, headers=_h(base, clave))
        assert r.status_code == 200, r.text
        assert asunto in [x["asunto"] for x in r.json()], clave
    r = await cliente_api.get("/api/v1/requerimientos", params={"vigencia": 2026}, headers=_h(base, "secB"))
    assert all(x["asunto"] != asunto for x in r.json())
    # Histórico: cada rol recibe el asunto tal como está en la base (ningún texto oculto).
    filas_bd = {
        (f["organismo"], f["asunto"])
        for f in await conexion_admin.fetch("select organismo, asunto from public.historico_requerimientos")
    }
    for clave in (*LECTORES_A, "secB"):
        r = await cliente_api.get("/api/v1/historico/radicados", headers=_h(base, clave))
        assert r.status_code == 200, r.text
        filas = r.json()["filas"]
        assert {(x["org"], x["asu"]) for x in filas if not x["regApp"]} <= filas_bd, clave
        # Lo registrado en la app (fallas 11 y 12) llega con su asunto completo, también el que se acaba de crear
        if clave in LECTORES_A:
            assert asunto in [x["asu"] for x in filas if x["regApp"]], clave
        else:
            assert asunto not in [x["asu"] for x in filas], clave
