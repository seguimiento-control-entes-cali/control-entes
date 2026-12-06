"""B-25 de punta a punta contra PostgreSQL de PRUEBA: eventos (300) y verificación de la cadena, a través de la API.

Contrato: ``RepositorioAuditoria`` (``frontend/src/datos/contratos/index.ts:182-190``). Lista blanca de SQL ENCENDIDA.
La base es la de la sesión de pruebas (``preparar_bd``): alcalde y control interno tienen factor verificado.
"""

from __future__ import annotations

import json
from datetime import datetime

import asyncpg
import httpx2
import pytest

from control_entes.core.sesion import Aal
from tests.ayudas import cabecera, token_de
from tests.integracion.preparar_bd import BaseDePrueba

pytestmark = pytest.mark.anyio

EVENTOS = "/api/v1/auditoria/eventos"
VERIFICAR = "/api/v1/auditoria/verificar"
CAMPOS = {"id", "tabla", "accion", "registro_id", "usuario", "payload", "cambios", "prev_hash", "hash", "created_at"}


def _h(base: BaseDePrueba, clave: str, aal: Aal = "aal2") -> dict[str, str]:
    return cabecera(token_de(base.cuentas[clave].id, aal))


async def _total(con: asyncpg.Connection[asyncpg.Record]) -> int:
    return int(await con.fetchval("select count(*) from public.audit_log"))


async def _asegurar_mas_de_300_eventos(con: asyncpg.Connection[asyncpg.Record]) -> None:
    """Cada ``update`` de ``entes`` deja un evento (``trg_audit_entes``, ``01_schema.sql:241``); se hacen los que falten
    para pasar de 300 y probar el límite. Como superusuario de la PRUEBA el evento se firma como «sistema»."""
    faltan = 305 - await _total(con)
    ente = int(await con.fetchval("select min(id) from public.entes"))
    for i in range(max(0, faltan)):
        await con.execute("update public.entes set sigla = $2 where id = $1", ente, f"P{i % 7}")


@pytest.mark.parametrize("clave", ["admin", "alcalde", "ci"])
async def test_supervision_recibe_los_300_mas_recientes_del_mas_nuevo_al_mas_antiguo(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], clave: str
) -> None:
    await _asegurar_mas_de_300_eventos(conexion_admin)
    r = await cliente_api.get(EVENTOS, headers=_h(base, clave))
    assert r.status_code == 200, r.text
    eventos = r.json()
    assert len(eventos) == 300
    ids = [e["id"] for e in eventos]
    assert ids == sorted(ids, reverse=True)
    assert ids[0] == int(await conexion_admin.fetchval("select max(id) from public.audit_log"))
    assert all(set(e) == CAMPOS for e in eventos)
    fila = await conexion_admin.fetchrow(
        "select payload::text as p, cambios::text as c, hash, created_at from public.audit_log where id = $1", ids[0]
    )
    assert fila is not None
    assert eventos[0]["payload"] == json.loads(fila["p"])  # JSON de verdad, no texto
    assert eventos[0]["cambios"] == json.loads(fila["c"])
    assert eventos[0]["hash"] == fila["hash"]
    assert datetime.fromisoformat(eventos[0]["created_at"]) == fila["created_at"]


@pytest.mark.parametrize(
    ("clave", "aal", "codigo"),
    [
        ("secA", "aal2", "sin_permiso"),
        ("enlA", "aal2", "sin_permiso"),
        ("secB", "aal2", "sin_permiso"),
        ("inactivo", "aal2", "cuenta_inactiva"),
        ("admin", "aal1", "sin_permiso"),
        ("alcalde", "aal1", "sin_permiso"),
    ],
)
async def test_dependencias_y_sesiones_sin_rol_no_ven_los_eventos(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, clave: str, aal: Aal, codigo: str
) -> None:
    r = await cliente_api.get(EVENTOS, headers=_h(base, clave, aal))
    assert (r.status_code, r.json()["codigo"]) == (403, codigo)


async def test_sin_token_401(cliente_api: httpx2.AsyncClient) -> None:
    assert (await cliente_api.get(EVENTOS)).status_code == 401
    assert (await cliente_api.post(VERIFICAR)).status_code == 401


@pytest.mark.parametrize("clave", ["admin", "alcalde", "ci", "secA", "enlA", "secB"])
async def test_cualquier_rol_verifica_la_cadena_completa(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], clave: str
) -> None:
    r = await cliente_api.post(VERIFICAR, headers=_h(base, clave))
    assert r.status_code == 200, r.text
    assert r.json() == {"ok": True, "total": await _total(conexion_admin), "primer_id_roto": None}


@pytest.mark.parametrize(("clave", "aal"), [("inactivo", "aal2"), ("admin", "aal1"), ("ci", "aal1")])
async def test_sin_rol_efectivo_no_verifica(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, clave: str, aal: Aal
) -> None:
    assert (await cliente_api.post(VERIFICAR, headers=_h(base, clave, aal))).status_code == 403


async def test_la_verificacion_tiene_limite_de_frecuencia_por_usuario(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba
) -> None:
    assert (await cliente_api.post(VERIFICAR, headers=_h(base, "secA"))).status_code == 200
    r = await cliente_api.post(VERIFICAR, headers=_h(base, "secA"))
    assert r.status_code == 429
    assert r.json()["codigo"] == "demasiadas_solicitudes"
    assert 1 <= int(r.headers["retry-after"]) <= 30
    assert "espere" in r.json()["detail"]
    assert (await cliente_api.post(VERIFICAR, headers=_h(base, "enlA"))).status_code == 200  # otro usuario sí


async def test_una_cadena_alterada_se_detecta_a_traves_del_backend(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Se altera UNA huella en la base de PRUEBA saltando los disparadores (solo el superusuario de la prueba puede) y
    se restaura al terminar. La verificación por la API debe señalar ese id."""
    victima = int(await conexion_admin.fetchval("select id from public.audit_log order by id offset 1 limit 1"))
    original = await conexion_admin.fetchval("select hash from public.audit_log where id = $1", victima)
    await conexion_admin.execute("set session_replication_role = replica")
    try:
        await conexion_admin.execute("update public.audit_log set hash = repeat('0', 64) where id = $1", victima)
        r = await cliente_api.post(VERIFICAR, headers=_h(base, "admin"))
        assert r.status_code == 200
        assert r.json() == {"ok": False, "total": 2, "primer_id_roto": victima}  # es la 2.ª fila de la cadena
    finally:
        await conexion_admin.execute("update public.audit_log set hash = $2 where id = $1", victima, original)
        await conexion_admin.execute("reset session_replication_role")
    r2 = await cliente_api.post(VERIFICAR, headers=_h(base, "ci"))
    assert r2.json()["ok"] is True
