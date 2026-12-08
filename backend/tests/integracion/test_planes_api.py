"""B-36, parte 1 (lectura de ``planes``) de punta a punta contra PostgreSQL de PRUEBA, con la lista blanca de SQL
ENCENDIDA y en una base APARTE (``ce_planes_<aleatorio>``) para no cambiar los datos que usan las demás pruebas.

Datos ficticios (además de los de ``preparar_bd._datos_ficticios``: plan P1 con los hallazgos c1 y c2 sin dependencia y
las acciones d1 de A y d2 de B):

* P1: avances v1 (d1, A) y v2 (d2, B), un traslado, una prórroga, un informe semestral y tres documentos (uno del
  admin, uno que subió el secretario de A y uno que subió el secretario de B, este en la papelera);
* P2: lo creó el secretario de A y no tiene hallazgos ni acciones (``created_by = auth.uid()``, 28:199);
* P3: un hallazgo de la dependencia B sin acciones (28:200 y 28:221).

Qué debe ver cada uno, según las políticas (fuentes en ``modules/planes/infraestructura/repositorio_bd.py``): la
supervisión todo; el secretario de A, P1 y P2 con solo lo de A y su propio documento; el enlace de A, P1 con lo de A
(P2 no: no lo creó él); el secretario de B, P1 y P3 con lo de B y su documento; la cuenta inactiva, 403.
"""

from __future__ import annotations

import json
import secrets
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

import asyncpg
import httpx2
import pytest

from control_entes.core.almacen import AlmacenEnMemoria
from control_entes.core.bd import crear_pool
from control_entes.main import crear_app
from control_entes.modules.planes.dominio.modelos import MENSAJE_PLAN_NO_EXISTE, TABLAS
from tests.ayudas import VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba
from tests.integracion.preparar_bd import (
    INSTALADOR,
    SUPABASE_SIMULADO,
    BaseDePrueba,
    Cuenta,
    _borrar_base,
    _datos_ficticios,
    ejecutar,
    url_para,
)

pytestmark = pytest.mark.anyio

API = "/api/v1/planes"
P1 = "00000000-0000-4000-8000-0000000000b1"
P2 = "00000000-0000-4000-8000-0000000000b2"
P3 = "00000000-0000-4000-8000-0000000000b3"
C1, C2, H3 = (
    "00000000-0000-4000-8000-0000000000c1",
    "00000000-0000-4000-8000-0000000000c2",
    "00000000-0000-4000-8000-0000000000c3",
)
D1, D2 = "00000000-0000-4000-8000-0000000000d1", "00000000-0000-4000-8000-0000000000d2"
V1, V2 = "00000000-0000-4000-8000-0000000000e1", "00000000-0000-4000-8000-0000000000e2"
T1 = "00000000-0000-4000-8000-0000000000f1"
R1 = "00000000-0000-4000-8000-0000000000f2"
I1 = "00000000-0000-4000-8000-0000000000f3"
DOC_ADMIN, DOC_SEC_A, DOC_SEC_B = (
    "00000000-0000-4000-8000-000000000101",
    "00000000-0000-4000-8000-000000000102",
    "00000000-0000-4000-8000-000000000103",
)
TODO: dict[str, set[str]] = {
    "planes": {P1, P2, P3},
    "hallazgos": {C1, C2, H3},
    "acciones": {D1, D2},
    "avances": {V1, V2},
    "traslados": {T1},
    "prorrogas": {R1},
    "informes": {I1},
    "documentos": {DOC_ADMIN, DOC_SEC_A, DOC_SEC_B},
}
_VACIO: dict[str, set[str]] = {"traslados": set(), "prorrogas": set(), "informes": set()}
ESPERADO: dict[str, dict[str, set[str]]] = {
    "admin": TODO,
    "alcalde": TODO,
    "ci": TODO,
    "secA": {
        "planes": {P1, P2},
        "hallazgos": {C1},
        "acciones": {D1},
        "avances": {V1},
        **_VACIO,
        "documentos": {DOC_SEC_A},
    },
    "enlA": {"planes": {P1}, "hallazgos": {C1}, "acciones": {D1}, "avances": {V1}, **_VACIO, "documentos": set()},
    "secB": {
        "planes": {P1, P3},
        "hallazgos": {C2, H3},
        "acciones": {D2},
        "avances": {V2},
        **_VACIO,
        "documentos": {DOC_SEC_B},
    },
}
LISTAS = ("planes", "hallazgos", "acciones", "avances", "traslados", "prorrogas", "informes", "documentos")
TABLA_DE = {
    "planes": "pm_planes",
    "hallazgos": "pm_hallazgos",
    "acciones": "pm_acciones",
    "avances": "pm_avances",
    "traslados": "pm_traslados",
    "prorrogas": "pm_prorrogas",
    "informes": "pm_informes_avance",
    "documentos": "archivo_documentos",
}


@dataclass(frozen=True, slots=True)
class BasePlanes:
    nombre: str
    url_admin: str
    url_app: str
    cuentas: dict[str, Cuenta]


async def _sembrar(con: asyncpg.Connection[asyncpg.Record], cuentas: dict[str, Cuenta]) -> None:
    """Datos ficticios de planes. ``pm.interno`` apaga las guardas SOLO en esta conexión de preparación."""
    dep_a, dep_b = cuentas["secA"].dependencia_id, cuentas["secB"].dependencia_id
    huella = "ab" * 32
    await con.execute("select set_config('pm.interno', '1', false)")
    await con.execute(
        "insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, created_by,"
        " puntaje_cgsc)"
        " values ($1::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan de A', '2026-02-01', $2::uuid, 87.35),"
        " ($3::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan de B', '2025-12-01', null, null)",
        P2,
        cuentas["secA"].id,
        P3,
    )
    await con.execute(
        "insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, cuantia, connotaciones,"
        " causa_detalle, orden) values ($1::uuid, $2::uuid, '9', 'PRUEBA · hallazgo de B', $3, 1234567.50,"
        " array['fiscal','disciplinaria'], '{\"metodo\": \"5 porqués\", \"pasos\": [1, 2]}'::jsonb, 1)",
        H3,
        P3,
        dep_b,
    )
    await con.execute(
        # horas con microsegundos que terminan en cero y sin fracción: PostgreSQL las escribe sin esos ceros
        "insert into public.pm_avances (id, accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,"
        " created_at) values ($1::uuid, $2::uuid, $3::uuid, $4, '2026-06-30', 10, 'PRUEBA · avance de A',"
        " '2026-07-01 15:00:00.16004+00'),"
        " ($5::uuid, $6::uuid, $3::uuid, $7, '2026-06-30', 2.5, 'PRUEBA · avance de B', '2026-07-02 15:00:00+00')",
        V1,
        D1,
        P1,
        dep_a,
        V2,
        D2,
        dep_b,
    )
    await con.execute(
        "insert into public.pm_traslados (id, plan_id, hallazgo_id, tipo, destino) values"
        " ($1::uuid, $2::uuid, $3::uuid, 'fiscal', 'Contraloría ficticia')",
        T1,
        P1,
        C1,
    )
    await con.execute(
        "insert into public.pm_prorrogas (id, plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior,"
        " fecha_nueva) values ($1::uuid, $2::uuid, $3::uuid, 'accion', '2026-11-01', '2026-12-31', '2027-03-31')",
        R1,
        P1,
        D1,
    )
    await con.execute(
        "insert into public.pm_informes_avance (id, plan_id, corte, fecha_envio) values"
        " ($1::uuid, $2::uuid, '2026-06-30', '2026-07-15')",
        I1,
        P1,
    )
    await con.execute(
        "insert into public.archivo_documentos (id, plan_id, tipo, nombre, path, sha256, subido_por, eliminado_at)"
        " values ($1::uuid, $4::uuid, 'informe_final', 'admin.pdf', $4 || '/admin.pdf', $5, $6::uuid, null),"
        " ($2::uuid, $4::uuid, 'otro', 'sec-a.pdf', $4 || '/sec-a.pdf', $5, $7::uuid, null),"
        " ($3::uuid, $4::uuid, 'otro', 'sec-b.pdf', $4 || '/sec-b.pdf', $5, $8::uuid, now())",
        DOC_ADMIN,
        DOC_SEC_A,
        DOC_SEC_B,
        P1,
        huella,
        cuentas["admin"].id,
        cuentas["secA"].id,
        cuentas["secB"].id,
    )
    await con.execute("select set_config('pm.interno', '', false)")


async def _crear_base(base: BaseDePrueba) -> BasePlanes:
    clave = urlsplit(base.url_app).password
    assert clave
    nombre = "ce_planes_" + secrets.token_hex(6)
    servidor = await asyncpg.connect(base.url_admin_servidor)
    try:
        await servidor.execute(f'create database "{nombre}"')  # nombre generado aquí, sin entrada externa
    finally:
        await servidor.close()
    url_admin = url_para(base.url_admin_servidor, nombre)
    con = await asyncpg.connect(url_admin)
    try:
        await con.execute(SUPABASE_SIMULADO.read_text(encoding="utf-8"))
        await con.execute(INSTALADOR.read_text(encoding="utf-8"))
        cuentas = await _datos_ficticios(con)
        await _sembrar(con, cuentas)
    finally:
        await con.close()
    return BasePlanes(nombre, url_admin, url_para(base.url_admin_servidor, nombre, "ce_app", clave), cuentas)


@pytest.fixture(scope="module")
def base_planes(base: BaseDePrueba) -> Iterator[BasePlanes]:
    creada = ejecutar(_crear_base(base))
    try:
        yield creada
    finally:
        ejecutar(_borrar_base(base.url_admin_servidor, creada.nombre))


@dataclass(frozen=True, slots=True)
class Entorno:
    cliente: httpx2.AsyncClient
    base: BasePlanes

    def h(self, clave: str) -> dict[str, str]:
        return cabecera(token_de(self.base.cuentas[clave].id, "aal2"))


@pytest.fixture
async def e(base_planes: BasePlanes, sql_revisado_como_en_produccion: None) -> AsyncIterator[Entorno]:
    pool = await crear_pool(base_planes.url_app, min_size=1, max_size=1)
    try:
        app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), pool=pool, almacen=AlmacenEnMemoria())
        transporte = httpx2.ASGITransport(app=app)
        async with httpx2.AsyncClient(transport=transporte, base_url="http://backend.prueba") as cliente:
            yield Entorno(cliente, base_planes)
    finally:
        await pool.close()


def _ids(cuerpo: dict[str, Any], lista: str) -> set[str]:
    return {str(f["id"]) for f in cuerpo[lista]}


# --- GET /datos: cada rol ve solo lo suyo ---------------------------------------------------------------------------


@pytest.mark.parametrize("quien", list(ESPERADO))
async def test_datos_cada_rol_ve_solo_lo_suyo(e: Entorno, quien: str) -> None:
    r = await e.cliente.get(f"{API}/datos", headers=e.h(quien))
    assert r.status_code == 200, r.text
    cuerpo = r.json()
    assert {lista: _ids(cuerpo, lista) for lista in LISTAS} == ESPERADO[quien]
    assert (cuerpo["v19"], cuerpo["v20"], cuerpo["v28"], cuerpo["v31"]) == (True, True, True, True)


async def test_la_cuenta_inactiva_no_ve_nada(e: Entorno) -> None:
    for ruta in ("/datos", "", f"/{P1}"):
        r = await e.cliente.get(API + ruta, headers=e.h("inactivo"))
        assert r.status_code == 403, ruta


async def test_sin_sesion_es_401(e: Entorno) -> None:
    assert (await e.cliente.get(f"{API}/datos")).status_code == 401


@pytest.mark.parametrize("lista", LISTAS)
async def test_el_orden_es_el_de_la_3_0(e: Entorno, lista: str) -> None:
    orden = {t.nombre: t.orden for t in TABLAS}[TABLA_DE[lista]]
    cuerpo = (await e.cliente.get(f"{API}/datos", headers=e.h("admin"))).json()
    claves = [(f[orden] is None, f[orden], f["id"]) for f in cuerpo[lista]]  # asc, nulos al final (PostgreSQL)
    assert claves == sorted(claves)


async def test_datos_es_lo_mismo_que_postgrest_daria_a_la_supervision(e: Entorno) -> None:
    """Cada fila es ``to_jsonb`` de la fila de la base (lo que PostgREST arma con ``json_agg``) con la zona UTC de
    Supabase: mismas columnas, mismos valores y mismos tipos de JSON."""
    cuerpo = (await e.cliente.get(f"{API}/datos", headers=e.h("ci"))).json()
    con = await asyncpg.connect(e.base.url_admin)
    try:
        await con.execute("set timezone = 'UTC'")
        for lista, tabla in TABLA_DE.items():
            filas = await con.fetch(f"select to_jsonb(t)::text as fila from public.{tabla} t")  # noqa: S608 - nombre fijo de TABLA_DE
            postgrest = {json.loads(f["fila"])["id"]: json.loads(f["fila"]) for f in filas}
            backend = {f["id"]: f for f in cuerpo[lista]}
            assert backend == postgrest, lista
    finally:
        await con.close()


async def test_tipos_de_un_hallazgo_con_numeros_listas_y_json(e: Entorno) -> None:
    cuerpo = (await e.cliente.get(f"{API}/datos", headers=e.h("secB"))).json()
    h3 = next(h for h in cuerpo["hallazgos"] if h["id"] == H3)
    assert h3["cuantia"] == 1234567.5
    assert h3["connotaciones"] == ["fiscal", "disciplinaria"]
    assert h3["causa_detalle"] == {"metodo": "5 porqués", "pasos": [1, 2]}
    assert h3["dependencia_id"] == e.base.cuentas["secB"].dependencia_id
    v2 = next(v for v in cuerpo["avances"] if v["id"] == V2)
    assert v2["cantidad"] == 2.5
    assert v2["created_at"] == "2026-07-02T15:00:00+00:00"
    v1 = next(v for v in (await e.cliente.get(f"{API}/datos", headers=e.h("secA"))).json()["avances"])
    assert v1["created_at"] == "2026-07-01T15:00:00.16004+00:00"  # como to_jsonb, no «.160040»


# --- GET "" y GET /{id} ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize("quien", list(ESPERADO))
async def test_lista_de_planes_por_rol(e: Entorno, quien: str) -> None:
    r = await e.cliente.get(API, headers=e.h(quien))
    assert r.status_code == 200, r.text
    assert {p["id"] for p in r.json()} == ESPERADO[quien]["planes"]


@pytest.mark.parametrize("quien", list(ESPERADO))
async def test_detalle_de_p1_trae_solo_lo_que_cada_rol_ve(e: Entorno, quien: str) -> None:
    r = await e.cliente.get(f"{API}/{P1}", headers=e.h(quien))
    assert r.status_code == 200, r.text
    cuerpo = r.json()
    assert cuerpo["plan"]["id"] == P1
    for lista in LISTAS[1:]:
        # todo lo visible de los datos sembrados cuelga de P1, salvo el hallazgo H3 (es de P3)
        assert _ids(cuerpo, lista) == ESPERADO[quien][lista] - {H3}, lista


@pytest.mark.parametrize(
    ("quien", "plan", "codigo"),
    [
        ("secA", P2, 200),
        ("enlA", P2, 404),  # misma dependencia pero no lo creó (28:199)
        ("secB", P2, 404),
        ("secA", P3, 404),  # otra dependencia: «no existe», sin revelar nada
        ("secB", P3, 200),
        ("alcalde", P3, 200),
        ("admin", "00000000-0000-4000-8000-00000000ffff", 404),
    ],
)
async def test_detalle_de_un_plan_ajeno_o_inexistente_es_404(e: Entorno, quien: str, plan: str, codigo: int) -> None:
    r = await e.cliente.get(f"{API}/{plan}", headers=e.h(quien))
    assert r.status_code == codigo, r.text
    if codigo == 404:
        assert r.json()["detail"] == MENSAJE_PLAN_NO_EXISTE


async def test_detalle_de_p3_para_b_trae_su_hallazgo(e: Entorno) -> None:
    cuerpo = (await e.cliente.get(f"{API}/{P3}", headers=e.h("secB"))).json()
    assert _ids(cuerpo, "hallazgos") == {H3}
    assert all(not cuerpo[lista] for lista in LISTAS[2:])


async def test_id_que_no_es_uuid_es_422(e: Entorno) -> None:
    assert (await e.cliente.get(f"{API}/no-es-un-uuid", headers=e.h("admin"))).status_code == 422


async def test_la_lectura_no_cambia_nada_ni_escribe_en_la_auditoria(e: Entorno) -> None:
    con = await asyncpg.connect(e.base.url_admin)
    try:
        antes = await con.fetchval("select count(*) from public.audit_log")
        for quien in ESPERADO:
            await e.cliente.get(f"{API}/datos", headers=e.h(quien))
            await e.cliente.get(f"{API}/{P1}", headers=e.h(quien))
        assert await con.fetchval("select count(*) from public.audit_log") == antes
    finally:
        await con.close()
