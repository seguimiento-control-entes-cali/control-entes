"""RS-1 (revisión senior del 8-dic-2026): idas y vueltas a la base por petición, MEDIDAS con un proxy que las cuenta.

Un «viaje» es cada vez que el backend envía algo a PostgreSQL después de haber recibido una respuesta, es decir, cada
espera de red (``tests/integracion/proxy_viajes.py``). Con el servidor del backend lejos de Supabase cada viaje cuesta
la latencia completa de ida y vuelta, por eso se cuentan y se ponen topes que fallan si alguien vuelve a agregar viajes.

Se mide la SEGUNDA petición igual (la primera calienta la conexión: asyncpg pide una vez por conexión la descripción de
algunos tipos). Se cuentan dos cosas:

* «en el camino»: los viajes que hace la petición ANTES de responder (lo que siente el usuario);
* «en total»: además, los de terminar la transacción de solo lectura y limpiar la conexión al devolverla al pool, que
  corren en segundo plano después de responder (ocupan la conexión, no hacen esperar al usuario).

Antes del cambio (main 156b004, medido con este mismo proxy, ver DISENO_BACKEND §25): GET /identidad/yo 18 viajes;
POST /identidad/acceso 36; GET /catalogos/entes 36. Todo en el camino (la petición esperaba también la limpieza).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import dataclass
from urllib.parse import urlsplit, urlunsplit

import asyncpg
import httpx2
import pytest

from control_entes.core.almacen import AlmacenEnMemoria
from control_entes.core.bd import crear_pool
from control_entes.core.contexto_bd import esperar_devoluciones
from control_entes.main import crear_app
from tests.ayudas import VerificadorSimulado, cabecera, token_de
from tests.ayudas_funciones import FuncionesSimuladas
from tests.conftest import config_de_prueba
from tests.integracion.preparar_bd import BaseDePrueba
from tests.integracion.proxy_viajes import ProxyQueCuentaViajes

pytestmark = pytest.mark.anyio

# Topes acordados (RS-1). En el camino: perfil (4) + datos de solo lectura con una consulta (8); una escritura suma el
# COMMIT (1). En segundo plano, por transacción: fin de la de solo lectura (1) + comprobación de la conexión (2) +
# DISCARD ALL (1). El detalle de cada viaje está en DISENO_BACKEND §25.
MAX_EN_EL_CAMINO = {"yo": 8, "acceso": 13, "entes": 12}
MAX_EN_TOTAL = {"yo": 12, "acceso": 21, "entes": 20}


@dataclass
class Medicion:
    cliente: httpx2.AsyncClient
    proxy: ProxyQueCuentaViajes


def _por_el_proxy(url: str, puerto: int) -> str:
    partes = urlsplit(url)
    credenciales, _, _ = partes.netloc.rpartition("@")
    return urlunsplit(partes._replace(netloc=f"{credenciales}@127.0.0.1:{puerto}"))


@pytest.fixture
async def medicion(base: BaseDePrueba, sql_revisado_como_en_produccion: None) -> AsyncIterator[Medicion]:
    destino = urlsplit(base.url_app)
    proxy = ProxyQueCuentaViajes(destino.hostname or "127.0.0.1", destino.port or 5432)
    puerto = await proxy.abrir()
    pool: asyncpg.Pool[asyncpg.Record] = await crear_pool(_por_el_proxy(base.url_app, puerto), min_size=1, max_size=1)
    app = crear_app(
        config_de_prueba(),
        verificador=VerificadorSimulado(),
        pool=pool,
        almacen=AlmacenEnMemoria(),
        funciones=FuncionesSimuladas(),
    )
    try:
        async with httpx2.AsyncClient(
            transport=httpx2.ASGITransport(app=app), base_url="http://backend.prueba"
        ) as cliente:
            yield Medicion(cliente, proxy)
    finally:
        await esperar_devoluciones()
        await pool.close()
        await proxy.cerrar()


async def _medir(m: Medicion, metodo: str, ruta: str, cabeceras: dict[str, str]) -> tuple[int, int, int]:
    """(código HTTP, viajes en el camino, viajes en total) de la SEGUNDA petición igual."""
    for _ in range(2):
        await esperar_devoluciones()
        m.proxy.reiniciar()
        r = await m.cliente.request(metodo, ruta, headers=cabeceras)
        en_el_camino = m.proxy.viajes
        await esperar_devoluciones()
    return r.status_code, en_el_camino, m.proxy.viajes


CASOS = [
    ("yo", "GET", "/api/v1/identidad/yo", 200),  # solo sesión: una transacción de solo lectura
    ("acceso", "POST", "/api/v1/identidad/acceso", 204),  # perfil + una escritura
    ("entes", "GET", "/api/v1/catalogos/entes", 200),  # perfil + una lectura
]


@pytest.mark.parametrize(("nombre", "metodo", "ruta", "esperado"), CASOS, ids=[c[0] for c in CASOS])
async def test_los_viajes_por_peticion_no_pasan_del_tope(
    medicion: Medicion, base: BaseDePrueba, nombre: str, metodo: str, ruta: str, esperado: int
) -> None:
    cabeceras = cabecera(token_de(base.cuentas["admin"].id, "aal2"))
    codigo, en_el_camino, total = await _medir(medicion, metodo, ruta, cabeceras)
    print(f"RS-1 {nombre}: {en_el_camino} viajes en el camino, {total} en total")  # noqa: T201 - medición
    assert codigo == esperado
    assert en_el_camino <= MAX_EN_EL_CAMINO[nombre], (nombre, en_el_camino)
    assert total <= MAX_EN_TOTAL[nombre], (nombre, total)


async def test_el_proxy_cuenta_de_verdad(medicion: Medicion, base: BaseDePrueba) -> None:
    """Prueba de la prueba: dos peticiones cuentan el doble que una (el contador no está pegado en cero ni en tope)."""
    cabeceras = cabecera(token_de(base.cuentas["admin"].id, "aal2"))
    _, una, _ = await _medir(medicion, "GET", "/api/v1/catalogos/entes", cabeceras)
    await esperar_devoluciones()
    medicion.proxy.reiniciar()
    for _ in range(2):
        r = await medicion.cliente.get("/api/v1/catalogos/entes", headers=cabeceras)
        assert r.status_code == 200
        await esperar_devoluciones()
    assert una > 0
    assert medicion.proxy.viajes >= 2 * una
