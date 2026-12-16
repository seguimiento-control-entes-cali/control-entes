"""B-53 contra PostgreSQL de PRUEBA: la cadena de auditoría se verifica de verdad, con la sesión del usuario y la lista
blanca de SQL encendida, y una cadena alterada apaga solo el grupo que escribió. Y una cuenta
cualquiera no puede apagar un grupo mandando datos que la base no admite."""

from __future__ import annotations

import dataclasses
from collections.abc import AsyncIterator
from pathlib import Path

import asyncpg
import httpx2
import pytest

from control_entes.core import monitor_estado
from control_entes.core.config import ConfigMonitor
from control_entes.core.monitor import Monitor
from control_entes.main import crear_app
from tests.ayudas import VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba
from tests.integracion.preparar_bd import BaseDePrueba

pytestmark = pytest.mark.anyio

TEMAS = "/api/v1/cruces/temas"
LLAVE = "2026|monitor|b53"


@pytest.fixture
async def vigilada(
    pool: asyncpg.Pool[asyncpg.Record], sql_revisado_como_en_produccion: None, tmp_path: Path
) -> AsyncIterator[tuple[httpx2.AsyncClient, Monitor]]:
    for grupo in ("lectura", "planes"):
        monitor_estado.encender(tmp_path, grupo, "prueba")
    config = dataclasses.replace(
        config_de_prueba(),
        grupos_api=(("lectura", "completo"), ("planes", "completo")),
        monitor=ConfigMonitor(directorio=tmp_path, cadena_s=5),
    )
    app = crear_app(config, verificador=VerificadorSimulado(), pool=pool)
    monitor: Monitor = app.state.monitor
    await monitor.iniciar()  # el transporte ASGI no ejecuta el ciclo de vida
    async with httpx2.AsyncClient(transport=httpx2.ASGITransport(app=app), base_url="http://backend.prueba") as c:
        yield c, monitor
    await monitor.detener()


async def _escribir_y_verificar(c: httpx2.AsyncClient, monitor: Monitor, base: BaseDePrueba) -> None:
    monitor._verificar_desde = 0.0  # sin esperar el intervalo
    r = await c.put(TEMAS, headers=cabecera(token_de(base.cuentas["admin"].id)), json={"llave": LLAVE, "tema": "obras"})
    assert r.status_code == 204, r.text
    assert monitor._verificacion is not None
    await monitor._verificacion


async def test_una_cuenta_cualquiera_no_apaga_un_grupo_con_datos_imposibles(
    vigilada: tuple[httpx2.AsyncClient, Monitor], base: BaseDePrueba
) -> None:
    c, monitor = vigilada
    como_enlace = cabecera(token_de(base.cuentas["enlA"].id))
    for _ in range(6):
        r = await c.get(
            "/api/v1/planes/informes/buscar", params={"contraloria": "a\0", "numero": "1"}, headers=como_enlace
        )
        assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos")  # antes: 500
    informe = {"alcance": "\0", "vigencias": "2026", "corte": "2026-01-01", "n": 1, "huella": "a"}
    for _ in range(6):
        r = await c.post("/api/v1/actividad/informes", json=informe, headers=como_enlace)
        assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos")
    assert monitor.activo("planes")
    assert monitor.activo("lectura")


async def test_cadena_integra_no_apaga_y_cadena_alterada_apaga_el_grupo_que_escribio(
    vigilada: tuple[httpx2.AsyncClient, Monitor],
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    c, monitor = vigilada
    await _escribir_y_verificar(c, monitor, base)
    assert not monitor._grupos["lectura"].sin_verificar  # se verificó de verdad (si fallara, quedaría pendiente)
    assert monitor.activo("lectura")

    victima = int(await conexion_admin.fetchval("select id from public.audit_log order by id offset 1 limit 1"))
    original = await conexion_admin.fetchval("select hash from public.audit_log where id = $1", victima)
    await conexion_admin.execute("set session_replication_role = replica")
    try:
        await conexion_admin.execute("update public.audit_log set hash = repeat('0', 64) where id = $1", victima)
        await _escribir_y_verificar(c, monitor, base)
    finally:
        await conexion_admin.execute("update public.audit_log set hash = $2 where id = $1", victima, original)
        await conexion_admin.execute("reset session_replication_role")
        await conexion_admin.execute("delete from public.tema_manual where row_key = $1", LLAVE)

    assert (await c.get("/api/v1/interruptor")).json() == {"grupos": {"planes": "completo"}}
    await monitor.revisar()
    assert (await c.get("/api/v1/interruptor")).json() == {"grupos": {"planes": "completo"}}  # también desde el disco
