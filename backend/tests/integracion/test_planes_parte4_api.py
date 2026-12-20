"""B-36, parte 4 (importación, papelera, prórrogas, informes, formulación y SIA) de punta a punta contra PostgreSQL de
PRUEBA, con la lista blanca de SQL ENCENDIDA y en una base APARTE (``ce_planes_p4_<aleatorio>``) para no cambiar los
datos de las demás pruebas.

La BASE decide (``pm_importar`` 39, ``pm_papelera``/``pm_restaurar`` 20, ``pm_pror_write`` 20 + guarda del 44,
``pm_resolver_prorroga`` 44, ``pm_inf_write`` 20, ``pm_enviar_formulacion`` 36, ``pm_revisar_formulacion`` 40,
``pm_marcar_sia`` 28, ``pm_buscar_informe`` 39). Aquí se comprueba que el backend llama como el usuario, que la base
niega lo que debe con su texto y que el backend traduce bien. Donde la RUTA ya niega por rol, se prueba ADEMÁS la
base llamando al repositorio directamente con la sesión de esa cuenta (defensa en profundidad: la ruta no es la única
barrera). Datos ficticios propios (además de ``preparar_bd._datos_ficticios``), sembrados con ``pm.interno`` SOLO en
la conexión de preparación:

* PF (formulación): HB1 (dependencia A, borrador, con causa y acción) para que la envíe el enlace de A; HB2 (A, igual)
  para que la envíe el Super administrador (H3-A); HB3 (dependencia B, igual);
* PE (en ejecución): HX validado (A) con AX (avance 60 de 100: más de la mitad) y AY (avance 10);
* PS (en ejecución): HSA validado (A) y HSB validado (B), para el SIA;
* PB (en ejecución): HPB (B) con su acción, que el Super administrador elimina para la papelera.
"""

from __future__ import annotations

import copy
import json
import secrets
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit

import asyncpg
import httpx2
import pytest

from control_entes.core.almacen import AlmacenEnMemoria
from control_entes.core.bd import crear_pool
from control_entes.core.config import TOPE_CUERPO_POR_DEFECTO
from control_entes.core.sesion import Sesion
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.main import crear_app
from control_entes.modules.planes.dominio.escrituras import MENSAJE_NO_EXISTE, MENSAJE_SIN_PERMISO
from control_entes.modules.planes.dominio.parte4 import (
    MENSAJE_CORTE_INFORME,
    MENSAJE_IMPORTACION_GRANDE,
    MENSAJE_PRORROGA_FECHA_NUEVA,
    MENSAJE_PRORROGA_UNA_VEZ,
    MENSAJE_REGISTRO_REPETIDO,
    TOPE_BYTES_IMPORTACION,
    CambioP4,
    valores_para_bd_p4,
)
from control_entes.modules.planes.infraestructura.parte4_bd import RepositorioParte4Bd
from control_entes.shared.errores import DatosRechazados, SinPermiso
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
from tests.unit.test_planes_parte4 import carga_de_paridad

pytestmark = pytest.mark.anyio

API = "/api/v1/planes"


def _id(n: int) -> str:
    return f"00000000-0000-4000-8000-0000000{n:05x}"


PF, PE, PS, PB = _id(0x4001), _id(0x4002), _id(0x4003), _id(0x4004)
HB1, HB2, HB3, HX, HSA, HSB, HPB = (_id(0x4100 + i) for i in range(1, 8))
AB1, AB2, AB3, AX, AY, APB = (_id(0x4200 + i) for i in range(1, 7))
INEXISTENTE = _id(0xFFFFF)
DEP_FICTICIA_DEL_GENERADOR = 21  # generar_paridad_importar.mjs

# Textos de la base, tal cual (scripts 20, 28, 36, 39, 40 y 44).
SOLO_SUPERVISION_RESTAURA = "Solo el Super administrador o Control Interno restauran desde la papelera"  # 20:342
YA_RESTAURADO = "Este elemento ya fue restaurado"  # 20:349
NACE_SOLICITADA = (  # 44:165
    "Una prórroga se registra como «solicitada»; la respuesta de la Contraloría se registra después con su función"
)
RESPUESTA_SOLO_CON_FUNCION = (  # 44:181
    "La respuesta de una prórroga se registra solo con su función y el plazo pedido no se cambia: si quedó mal, se "
    "quita la solicitud y se registra de nuevo"
)
YA_RESUELTA_NO_SE_MODIFICA = "La prórroga ya fue resuelta: no se modifica"  # 44:177
YA_RESUELTA = "La prórroga ya fue resuelta"  # 44:106
SOLO_SUPERVISION_PRORROGAS = "Solo el Super administrador o Control Interno registran prórrogas"  # 44:101
ARTICULO_16_META = (
    "Artículo 16: la prórroga exige haber cumplido más de la mitad de la meta (avance validado)"  # 44:110
)
SOLO_LA_DEPENDENCIA_ENVIA = "Solo la dependencia responsable del hallazgo envía su formulación"  # 36:114
YA_ENVIADO = "Este hallazgo ya fue enviado o validado"  # 36:117
SOLO_CI_REVISA = "Solo Control Interno o el Super administrador validan o devuelven la formulación"  # 40:260
NO_LO_PROPIO = (  # 40:271
    "No puede validar ni devolver una formulación que usted mismo envió: la revisa otra persona de Control Interno"
)
DEVOLVER_CON_OBSERVACION = (
    "Para devolverlo escriba la observación con los ajustes que debe hacer la dependencia"  # 40:274
)
ESCRIBA_EL_NUMERO = "Escriba el número del informe final de la Contraloría"  # 39:293
SIN_HALLAZGOS = "El archivo no trae hallazgos"  # 39:289
FECHA_SIA = "Fecha de cargue no válida"  # 28:332


@dataclass(frozen=True, slots=True)
class BaseParte4:
    nombre: str
    url_admin: str
    url_app: str
    cuentas: dict[str, Cuenta]
    ente: int


async def _sembrar(con: asyncpg.Connection[asyncpg.Record], cuentas: dict[str, Cuenta]) -> None:
    dep_a, dep_b = cuentas["secA"].dependencia_id, cuentas["secB"].dependencia_id
    causa = ", causa_metodo, causa_raiz) values"
    await con.execute("select set_config('pm.interno', '1', false)")
    await con.execute(
        "insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values"
        " ($1::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p4 · PF', '2026-02-01', 'formulacion'),"
        " ($2::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p4 · PE', '2026-01-01', 'en_ejecucion'),"
        " ($3::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p4 · PS', '2026-01-01', 'en_ejecucion'),"
        " ($4::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p4 · PB', '2026-01-01', 'en_ejecucion')",
        PF,
        PE,
        PS,
        PB,
    )
    await con.execute(
        "insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, formulacion_estado, orden"
        + causa
        + " ($1::uuid, $8::uuid, '1', 'PRUEBA · HB1', $12, 'borrador', 1, 'cinco_porques', 'Causa raíz ficticia uno'),"
        " ($2::uuid, $8::uuid, '2', 'PRUEBA · HB2', $12, 'borrador', 2, 'cinco_porques', 'Causa raíz ficticia dos'),"
        " ($3::uuid, $8::uuid, '3', 'PRUEBA · HB3', $13, 'borrador', 3, 'cinco_porques', 'Causa raíz ficticia tres'),"
        " ($4::uuid, $9::uuid, 'X', 'PRUEBA · HX', $12, 'validado', 1, '', ''),"
        " ($5::uuid, $10::uuid, 'SA', 'PRUEBA · HSA', $12, 'validado', 1, '', ''),"
        " ($6::uuid, $10::uuid, 'SB', 'PRUEBA · HSB', $13, 'validado', 2, '', ''),"
        " ($7::uuid, $11::uuid, 'PB', 'PRUEBA · HPB', $13, 'validado', 1, '', '')",
        HB1,
        HB2,
        HB3,
        HX,
        HSA,
        HSB,
        HPB,
        PF,
        PE,
        PS,
        PB,
        dep_a,
        dep_b,
    )
    await con.execute(
        "insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin,"
        " cantidad, avance) values"
        " ($1::uuid, $7::uuid, $9::uuid, $15, 'PRUEBA · AB1', '2026-02-01', '2026-06-30', 100, 0),"
        " ($2::uuid, $7::uuid, $10::uuid, $15, 'PRUEBA · AB2', '2026-02-01', '2026-06-30', 100, 0),"
        " ($3::uuid, $7::uuid, $11::uuid, $16, 'PRUEBA · AB3', '2026-02-01', '2026-06-30', 100, 0),"
        " ($4::uuid, $8::uuid, $12::uuid, $15, 'PRUEBA · AX', '2026-01-01', '2026-06-30', 100, 60),"
        " ($5::uuid, $8::uuid, $12::uuid, $15, 'PRUEBA · AY', '2026-01-01', '2026-06-30', 100, 10),"
        " ($6::uuid, $14::uuid, $13::uuid, $16, 'PRUEBA · APB', '2026-01-01', '2026-06-30', 100, 0)",
        AB1,
        AB2,
        AB3,
        AX,
        AY,
        APB,
        PF,
        PE,
        HB1,
        HB2,
        HB3,
        HX,
        HPB,
        PB,
        dep_a,
        dep_b,
    )
    await con.execute("select set_config('pm.interno', '', false)")


async def _crear_base(base: BaseDePrueba) -> BaseParte4:
    clave = urlsplit(base.url_app).password
    assert clave
    nombre = "ce_planes_p4_" + secrets.token_hex(6)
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
        ente = int(await con.fetchval("select min(id) from public.entes"))
    finally:
        await con.close()
    return BaseParte4(nombre, url_admin, url_para(base.url_admin_servidor, nombre, "ce_app", clave), cuentas, ente)


@pytest.fixture(scope="module")
def base_parte4(base: BaseDePrueba) -> Iterator[BaseParte4]:
    creada = ejecutar(_crear_base(base))
    try:
        yield creada
    finally:
        ejecutar(_borrar_base(base.url_admin_servidor, creada.nombre))


@dataclass(frozen=True, slots=True)
class Entorno:
    cliente: httpx2.AsyncClient
    base: BaseParte4
    pool: asyncpg.Pool[asyncpg.Record]

    def h(self, clave: str) -> dict[str, str]:
        return cabecera(token_de(self.base.cuentas[clave].id, "aal2"))

    def repo(self, clave: str) -> RepositorioParte4Bd:
        """El repositorio con la sesión de esa cuenta, SIN pasar por la ruta (para probar que la base también niega)."""
        sesion = Sesion(sub=self.base.cuentas[clave].id, aal="aal2", vence=datetime.now(UTC) + timedelta(minutes=5))
        return RepositorioParte4Bd(TransaccionesDeUsuario(self.pool, sesion))

    async def consulta(self, sql: str, *argumentos: object) -> list[dict[str, Any]]:
        """Filas en JSON, leídas como dueño (sin RLS), solo para comprobar."""
        con = await asyncpg.connect(self.base.url_admin)
        try:
            filas = await con.fetch(sql, *argumentos)
        finally:
            await con.close()
        return [dict(json.loads(f[0])) for f in filas]

    async def fila(self, tabla: str, registro: str) -> dict[str, Any] | None:
        filas = await self.consulta(
            f"select to_jsonb(t)::text from public.{tabla} t where t.id = $1::uuid",  # noqa: S608 - tabla fija
            registro,
        )
        return filas[0] if filas else None

    async def interno(self, sql: str, *argumentos: object) -> None:
        con = await asyncpg.connect(self.base.url_admin)
        try:
            async with con.transaction():
                await con.execute("select set_config('pm.interno', '1', true)")
                await con.execute(sql, *argumentos)
        finally:
            await con.close()

    def carga(self, nombre: str, **plan: Any) -> dict[str, Any]:
        """Carga de paridad de la 3.0 con la dependencia ficticia del generador cambiada por la A de esta base."""
        carga = copy.deepcopy(carga_de_paridad(nombre))
        carga["plan"].update(plan)
        if carga["plan"].get("ente_id") is not None:
            carga["plan"]["ente_id"] = self.base.ente
        for h in carga["hallazgos"]:
            for a in h["acciones"]:
                if a["dependencia_id"] == DEP_FICTICIA_DEL_GENERADOR:
                    a["dependencia_id"] = self.base.cuentas["secA"].dependencia_id
        return carga


@pytest.fixture
async def e(base_parte4: BaseParte4, sql_revisado_como_en_produccion: None) -> AsyncIterator[Entorno]:
    pool = await crear_pool(base_parte4.url_app, min_size=1, max_size=2)
    try:
        app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), pool=pool, almacen=AlmacenEnMemoria())
        transporte = httpx2.ASGITransport(app=app)
        async with httpx2.AsyncClient(transport=transporte, base_url="http://backend.prueba") as cliente:
            yield Entorno(cliente, base_parte4, pool)
    finally:
        await pool.close()


def _error(r: httpx2.Response, estado: int, texto: str) -> None:
    assert r.status_code == estado, r.text
    assert r.json()["detail"] == texto, r.text


# --- sesión y cuenta --------------------------------------------------------------------------------------------------


async def test_sin_sesion_401_e_inactivo_403(e: Entorno) -> None:
    assert (await e.cliente.post(f"{API}/importaciones", json=e.carga("excel_pm01"))).status_code == 401
    assert (await e.cliente.get(f"{API}/papelera")).status_code == 401
    assert (await e.cliente.post(f"{API}/hallazgos/{HB1}/envio")).status_code == 401
    r = await e.cliente.post(f"{API}/hallazgos/{HB1}/envio", headers=e.h("inactivo"))
    assert r.status_code == 403
    r = await e.cliente.post(
        f"{API}/informes/buscar", json={"contraloria": "x", "numero": "1"}, headers=e.h("inactivo")
    )
    assert r.status_code == 403
    assert (await e.fila("pm_hallazgos", HB1) or {})["formulacion_estado"] == "borrador"


# --- importación (pm_importar, 39:270-371) ----------------------------------------------------------------------------


async def test_control_interno_importa_suscrito_con_avance_validado_igual_a_la_carga_de_la_3_0(e: Entorno) -> None:
    """Decisión de Erika («Importar Excel», 5-dic-2026): admin y Control Interno importan planes ya suscritos y con
    avances validados. Cada hallazgo y acción queda IGUAL a lo que armó el lector de Excel de la 3.0."""
    carga = e.carga("excel_pm01")
    r = await e.cliente.post(f"{API}/importaciones", json=carga, headers=e.h("ci"))
    assert r.status_code == 201, r.text
    plan_id = r.json()["id"]
    plan = await e.fila("pm_planes", plan_id)
    assert plan is not None
    for llave in ("formato", "contraloria", "ejercicio", "fecha_suscripcion", "estado", "observaciones", "ente_id"):
        assert plan[llave] == carga["plan"][llave], llave
    assert (plan["estado"], plan["created_by"]) == ("en_ejecucion", e.base.cuentas["ci"].id)
    hallazgos = await e.consulta(
        "select to_jsonb(h)::text from public.pm_hallazgos h where h.plan_id = $1::uuid order by h.orden", plan_id
    )
    assert len(hallazgos) == len(carga["hallazgos"])
    for fila, esperado in zip(hallazgos, carga["hallazgos"], strict=True):
        for llave in ("numero", "descripcion", "causa", "efecto", "connotaciones", "macroproceso", "dependencia_id"):
            assert fila[llave] == esperado[llave], llave
        assert fila["formulacion_estado"] == "validado"  # importado a un plan suscrito: ya formulado
    acciones = await e.consulta(
        "select to_jsonb(a)::text from public.pm_acciones a where a.plan_id = $1::uuid order by a.orden", plan_id
    )
    esperadas = [a for h in carga["hallazgos"] for a in h["acciones"]]
    assert len(acciones) == len(esperadas)
    for fila, esperado in zip(acciones, esperadas, strict=True):
        for llave in ("accion", "meta", "responsable", "lugar_verificacion", "fecha_inicio", "fecha_fin"):
            assert fila[llave] == esperado[llave], llave
        assert fila["dependencia_id"] == esperado["dependencia_id"]
        assert fila["cantidad"] == esperado["cantidad"]
        assert fila["avance"] == (esperado["avance"] or 0)
        assert fila["obs_ci"] == esperado["obs_ci"]
    avances = await e.consulta("select to_jsonb(v)::text from public.pm_avances v where v.plan_id = $1::uuid", plan_id)
    assert [(v["estado"], v["cantidad"], v["fecha_corte"]) for v in avances] == [("validado", 50, "2026-06-30")]


async def test_el_nuevo_plan_del_articulo_12_se_importa_en_formulacion_enlazado_al_original(e: Entorno) -> None:
    carga = e.carga("nuevo_plan", plan_origen_id=PE)
    r = await e.cliente.post(f"{API}/importaciones", json=carga, headers=e.h("admin"))
    assert r.status_code == 201, r.text
    plan = await e.fila("pm_planes", r.json()["id"])
    assert plan is not None
    assert (plan["estado"], plan["plan_origen_id"], plan["resolucion"]) == ("formulacion", PE, "")
    acciones = await e.consulta(
        "select to_jsonb(a)::text from public.pm_acciones a where a.plan_id = $1::uuid", r.json()["id"]
    )
    assert len(acciones) == sum(len(h["acciones"]) for h in carga["hallazgos"])


async def test_la_dependencia_importa_solo_en_formulacion_sus_acciones_y_sin_avances(e: Entorno) -> None:
    carga = e.carga("excel_pm01")
    _error(await e.cliente.post(f"{API}/importaciones", json=carga, headers=e.h("secA")), 422, ESCRIBA_EL_NUMERO)
    carga["plan"]["numero_informe"] = "INF-P4-1"
    carga["hallazgos"][1]["acciones"][0]["dependencia_id"] = e.base.cuentas["secB"].dependencia_id  # ajena
    r = await e.cliente.post(f"{API}/importaciones", json=carga, headers=e.h("secA"))
    assert r.status_code == 201, r.text
    plan_id = r.json()["id"]
    plan = await e.fila("pm_planes", plan_id)
    assert plan is not None
    assert plan["estado"] == "formulacion"  # aunque la carga diga «en_ejecucion»
    acciones = await e.consulta(
        "select to_jsonb(a)::text from public.pm_acciones a where a.plan_id = $1::uuid", plan_id
    )
    assert [a["dependencia_id"] for a in acciones] == [e.base.cuentas["secA"].dependencia_id]  # la de B no entró
    assert [a["obs_ci"] for a in acciones] == [""]
    avances = await e.consulta("select to_jsonb(v)::text from public.pm_avances v where v.plan_id = $1::uuid", plan_id)
    assert avances == []
    # otra dependencia no carga el mismo informe (la base lo busca aunque no pueda ver el plan)
    r = await e.cliente.post(f"{API}/importaciones", json=carga, headers=e.h("secB"))
    assert r.status_code == 422, r.text
    assert r.json()["detail"].startswith("Este informe ya fue cargado (plan «Auditoría ficticia de importación», por ")
    # y la búsqueda (pm_buscar_informe) lo encuentra para cualquier rol, sin correos
    r = await e.cliente.post(
        f"{API}/informes/buscar",
        json={"contraloria": "  contraloría general de santiago de cali ", "numero": "inf-p4-1"},
        headers=e.h("enlA"),
    )
    assert r.status_code == 200, r.text
    assert [(x["plan_id"], x["ejercicio"]) for x in r.json()] == [(plan_id, "Auditoría ficticia de importación")]
    assert "@" not in r.json()[0]["creado_por"]
    r = await e.cliente.post(f"{API}/informes/buscar", json={"contraloria": "x", "numero": ""}, headers=e.h("ci"))
    assert (r.status_code, r.json()) == (200, [])


async def test_importar_sin_hallazgos_o_con_el_alcalde(e: Entorno) -> None:
    carga = e.carga("excel_pm01")
    carga["hallazgos"] = []
    _error(await e.cliente.post(f"{API}/importaciones", json=carga, headers=e.h("admin")), 422, SIN_HALLAZGOS)
    assert (await e.cliente.post(f"{API}/importaciones", json=carga, headers=e.h("alcalde"))).status_code == 403


async def test_tope_de_bytes_de_la_importacion_o2(e: Entorno) -> None:
    """O2 (DISENO_BACKEND §22): la importación admite más que el tope por defecto (2 MB) y entra entera a la base; un
    cuerpo mayor que su tope propio se rechaza con 413 antes de leerlo, también con sesión, y no deja nada."""
    carga = e.carga("excel_pm01", numero_informe="O2-TOPE-1")
    for h in carga["hallazgos"]:
        base = h["acciones"][0]
        h["acciones"] = [{**base, "accion": f"{i:04d} " + "x" * 7000} for i in range(160)]
    cuerpo = json.dumps(carga, ensure_ascii=False).encode("utf-8")
    assert TOPE_CUERPO_POR_DEFECTO < len(cuerpo) < TOPE_BYTES_IMPORTACION
    r = await e.cliente.post(
        f"{API}/importaciones", content=cuerpo, headers={**e.h("ci"), "content-type": "application/json"}
    )
    assert r.status_code == 201, r.text[:300]
    filas = await e.consulta(
        "select jsonb_build_object('n', count(*))::text from public.pm_acciones where plan_id = $1::uuid",
        r.json()["id"],
    )
    assert filas[0]["n"] == 320

    planes_antes = await e.consulta("select jsonb_build_object('n', count(*))::text from public.pm_planes")
    grande = b'{"archivo": "' + b"x" * TOPE_BYTES_IMPORTACION + b'"}'
    r = await e.cliente.post(
        f"{API}/importaciones", content=grande, headers={**e.h("ci"), "content-type": "application/json"}
    )
    assert r.status_code == 413
    assert r.headers["content-type"].startswith("application/problem+json")
    assert (r.json()["detail"], r.json()["codigo"]) == (MENSAJE_IMPORTACION_GRANDE, "datos_invalidos")
    r = await e.cliente.post(f"{API}/importaciones", content=grande, headers={"content-type": "application/json"})
    assert r.status_code == 413  # sin sesión: el tope va ANTES de la sesión (no se lee el cuerpo para dar 401)
    assert await e.consulta("select jsonb_build_object('n', count(*))::text from public.pm_planes") == planes_antes


# --- papelera (pm_papelera y pm_restaurar, 20:300-375) ----------------------------------------------------------------


async def test_papelera_y_restauracion_sin_fuga_entre_dependencias(e: Entorno) -> None:
    # Script 60: se elimina con motivo; la papelera lo muestra
    motivo = {"motivo": "Registro ficticio de la prueba de papelera"}
    r = await e.cliente.post(f"{API}/hallazgos/{HPB}/eliminacion", json=motivo, headers=e.h("admin"))
    assert r.status_code == 204, r.text
    assert await e.fila("pm_hallazgos", HPB) is None
    assert await e.fila("pm_acciones", APB) is None
    r = await e.cliente.get(f"{API}/papelera", headers=e.h("ci"))
    assert r.status_code == 200, r.text
    elementos = [x for x in r.json() if x["registro_id"] == HPB]
    assert len(elementos) == 1
    x = elementos[0]
    assert (x["tabla"], x["plan_id"], x["dependientes"]) == ("pm_hallazgos", PB, 1)
    assert x["descripcion"] == "Hallazgo PB: PRUEBA · HPB"
    assert x["motivo"] == "Registro ficticio de la prueba de papelera"
    assert isinstance(x["audit_id"], str)
    audit_id = int(x["audit_id"])
    # ninguna dependencia (ni la dueña, B, ni otra, A) ve la papelera ni restaura: la ruta niega...
    for clave in ("secA", "enlA", "secB"):
        assert (await e.cliente.get(f"{API}/papelera", headers=e.h(clave))).status_code == 403
        r = await e.cliente.post(f"{API}/papelera/{audit_id}/restauracion", headers=e.h(clave))
        assert r.status_code == 403
    # ... y la BASE también, aunque se salte la ruta
    for clave in ("secA", "secB"):
        assert await e.repo(clave).papelera() == []
        with pytest.raises(DatosRechazados) as error:
            await e.repo(clave).restaurar(audit_id)
        assert str(error.value) == SOLO_SUPERVISION_RESTAURA
    assert await e.fila("pm_hallazgos", HPB) is None
    # Control Interno restaura el hallazgo con su acción
    r = await e.cliente.post(f"{API}/papelera/{audit_id}/restauracion", headers=e.h("ci"))
    assert (r.status_code, r.json()) == (200, {"resumen": "2 registro(s) restaurado(s)"}), r.text
    assert (await e.fila("pm_hallazgos", HPB) or {})["descripcion"] == "PRUEBA · HPB"
    assert (await e.fila("pm_acciones", APB) or {})["accion"] == "PRUEBA · APB"
    _error(await e.cliente.post(f"{API}/papelera/{audit_id}/restauracion", headers=e.h("admin")), 422, YA_RESTAURADO)
    r = await e.cliente.get(f"{API}/papelera", headers=e.h("admin"))
    assert all(x["registro_id"] != HPB for x in r.json())


# --- prórrogas (pm_pror_write 20:106-108, guarda del 44 y pm_resolver_prorroga 44:93-127) ---------------


def _prorroga(accion: str, **cambios: Any) -> dict[str, Any]:
    return {
        "plan_id": PE,
        "accion_id": accion,
        "tipo": "accion",
        "corte": None,
        "fecha_solicitud": "2026-06-01",
        "radicado_solicitud": "2026EE0000P401",
        "fecha_vencimiento_anterior": "2026-06-30",
        "fecha_nueva": "2026-07-30",
        "estado": "solicitada",
        "observaciones": "",
        **cambios,
    }


async def test_prorroga_editable_solo_como_dicta_el_44_y_resuelta_por_control_interno(e: Entorno) -> None:
    _error(
        await e.cliente.post(f"{API}/prorrogas", json=_prorroga(AX, estado="concedida"), headers=e.h("ci")),
        422,
        NACE_SOLICITADA,
    )
    _error(
        await e.cliente.post(f"{API}/prorrogas", json=_prorroga(AX, fecha_nueva="2026-06-30"), headers=e.h("ci")),
        422,
        MENSAJE_PRORROGA_FECHA_NUEVA,
    )
    r = await e.cliente.post(f"{API}/prorrogas", json=_prorroga(AX), headers=e.h("ci"))
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    fila = await e.fila("pm_prorrogas", pid)
    assert fila is not None
    assert (fila["estado"], fila["created_by"]) == ("solicitada", e.base.cuentas["ci"].id)
    _error(
        await e.cliente.post(f"{API}/prorrogas", json=_prorroga(AX), headers=e.h("admin")),
        409,
        MENSAJE_PRORROGA_UNA_VEZ,
    )
    # mientras está «solicitada» se corrigen el radicado, la fecha de la solicitud y las observaciones…
    cambios = {"radicado_solicitud": "2026EE0000P402", "fecha_solicitud": "2026-06-02", "observaciones": "Corregido"}
    r = await e.cliente.put(f"{API}/prorrogas/{pid}", json=cambios, headers=e.h("admin"))
    assert (r.status_code, r.json()) == (200, {"id": pid}), r.text
    fila = await e.fila("pm_prorrogas", pid)
    assert fila is not None
    assert {k: fila[k] for k in cambios} == cambios
    # … pero el estado, la respuesta y el plazo pedido no se escriben directo (44:180-182)
    for cuerpo in ({"estado": "concedida"}, {"fecha_nueva": "2026-08-15"}, {"plan_id": PS}):
        _error(
            await e.cliente.put(f"{API}/prorrogas/{pid}", json=cuerpo, headers=e.h("ci")),
            422,
            RESPUESTA_SOLO_CON_FUNCION,
        )
    _error(
        await e.cliente.put(f"{API}/prorrogas/{INEXISTENTE}", json=cambios, headers=e.h("ci")), 404, MENSAJE_NO_EXISTE
    )
    # la dependencia no registra ni resuelve: la ruta niega y la base también
    assert (await e.cliente.post(f"{API}/prorrogas", json=_prorroga(AY), headers=e.h("secA"))).status_code == 403
    cuerpo = {"estado": "concedida", "radicado": "", "fecha": "2026-07-01"}
    assert (
        await e.cliente.post(f"{API}/prorrogas/{pid}/resolucion", json=cuerpo, headers=e.h("secA"))
    ).status_code == 403
    with pytest.raises(SinPermiso) as permiso:
        await e.repo("secA").crear(CambioP4("pror", valores_para_bd_p4("pror", _prorroga(AY))))
    assert str(permiso.value) == MENSAJE_SIN_PERMISO
    with pytest.raises(DatosRechazados) as negado:
        await e.repo("secA").resolver_prorroga(pid, "concedida", "", date(2026, 7, 1))
    assert str(negado.value) == SOLO_SUPERVISION_PRORROGAS
    # Control Interno registra lo que concedió la Contraloría: cambia el plazo de la acción y guarda el original
    cuerpo = {"estado": "concedida", "radicado": "2026EE0000R401", "fecha": "2026-06-15"}
    r = await e.cliente.post(f"{API}/prorrogas/{pid}/resolucion", json=cuerpo, headers=e.h("ci"))
    assert r.status_code == 204, r.text
    fila = await e.fila("pm_prorrogas", pid)
    assert fila is not None
    assert (fila["estado"], fila["radicado_respuesta"], fila["fecha_respuesta"]) == (
        "concedida",
        "2026EE0000R401",
        "2026-06-15",
    )
    accion = await e.fila("pm_acciones", AX)
    assert accion is not None
    assert (accion["fecha_fin"], accion["fecha_fin_original"]) == ("2026-07-30", "2026-06-30")
    # resuelta: ya no se modifica ni se resuelve otra vez
    r = await e.cliente.put(f"{API}/prorrogas/{pid}", json={"observaciones": "otra"}, headers=e.h("ci"))
    _error(r, 422, YA_RESUELTA_NO_SE_MODIFICA)
    r = await e.cliente.post(f"{API}/prorrogas/{pid}/resolucion", json=cuerpo, headers=e.h("admin"))
    _error(r, 422, YA_RESUELTA)


async def test_el_super_administrador_de_respaldo_y_el_articulo_16(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}/prorrogas", json=_prorroga(AY), headers=e.h("admin"))
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    cuerpo = {"estado": "concedida", "radicado": "", "fecha": "2026-06-15"}
    _error(
        await e.cliente.post(f"{API}/prorrogas/{pid}/resolucion", json=cuerpo, headers=e.h("admin")),
        422,
        ARTICULO_16_META,
    )
    _error(
        await e.cliente.post(
            f"{API}/prorrogas/{pid}/resolucion", json={**cuerpo, "estado": "aprobada"}, headers=e.h("ci")
        ),
        422,
        "Estado de prórroga no válido",
    )
    r = await e.cliente.post(
        f"{API}/prorrogas/{pid}/resolucion", json={**cuerpo, "estado": "negada"}, headers=e.h("admin")
    )
    assert r.status_code == 204, r.text
    assert (await e.fila("pm_prorrogas", pid) or {})["estado"] == "negada"
    assert (await e.fila("pm_acciones", AY) or {})["fecha_fin"] == "2026-06-30"


# --- informes semestrales (pm_inf_write, 20:243-245) ------------------------------------------------------------------


def _informe(**cambios: Any) -> dict[str, Any]:
    return {
        "plan_id": PE,
        "corte": "2026-06-30",
        "fecha_envio": "2026-07-10",
        "radicado_orfeo": "2026EE0000I401",
        "documento_id": None,
        "observaciones": "",
        **cambios,
    }


async def test_informes_semestrales(e: Entorno) -> None:
    _error(
        await e.cliente.post(f"{API}/informes", json=_informe(corte="2026-05-31"), headers=e.h("ci")),
        422,
        MENSAJE_CORTE_INFORME,
    )
    r = await e.cliente.post(f"{API}/informes", json=_informe(), headers=e.h("ci"))
    assert r.status_code == 201, r.text
    iid = r.json()["id"]
    fila = await e.fila("pm_informes_avance", iid)
    assert fila is not None
    assert (fila["corte"], fila["created_by"]) == ("2026-06-30", e.base.cuentas["ci"].id)
    _error(
        await e.cliente.post(f"{API}/informes", json=_informe(), headers=e.h("admin")), 409, MENSAJE_REGISTRO_REPETIDO
    )
    r = await e.cliente.put(f"{API}/informes/{iid}", json={"observaciones": "Enviado"}, headers=e.h("admin"))
    assert (r.status_code, r.json()) == (200, {"id": iid}), r.text
    assert (await e.fila("pm_informes_avance", iid) or {})["observaciones"] == "Enviado"
    _error(
        await e.cliente.put(f"{API}/informes/{INEXISTENTE}", json={"observaciones": "x"}, headers=e.h("ci")),
        404,
        MENSAJE_NO_EXISTE,
    )
    assert (
        await e.cliente.post(f"{API}/informes", json=_informe(corte="2026-12-31"), headers=e.h("enlA"))
    ).status_code == 403
    with pytest.raises(SinPermiso):
        await e.repo("enlA").crear(CambioP4("inf", valores_para_bd_p4("inf", _informe(corte="2026-12-31"))))


# --- formulación (pm_enviar_formulacion 36:104-130 y pm_revisar_formulacion 40:252-282) ---------------


async def test_la_dependencia_envia_lo_suyo_y_control_interno_revisa(e: Entorno) -> None:
    _error(await e.cliente.post(f"{API}/hallazgos/{HB3}/envio", headers=e.h("secA")), 422, SOLO_LA_DEPENDENCIA_ENVIA)
    assert (await e.fila("pm_hallazgos", HB3) or {})["formulacion_estado"] == "borrador"
    r = await e.cliente.post(f"{API}/hallazgos/{HB1}/envio", headers=e.h("enlA"))
    assert r.status_code == 204, r.text
    fila = await e.fila("pm_hallazgos", HB1)
    assert fila is not None
    assert (fila["formulacion_estado"], fila["formulacion_enviado_uid"]) == ("enviado", e.base.cuentas["enlA"].id)
    _error(await e.cliente.post(f"{API}/hallazgos/{HB1}/envio", headers=e.h("secA")), 422, YA_ENVIADO)
    # Control Interno no envía (la ruta niega y la base también)
    assert (await e.cliente.post(f"{API}/hallazgos/{HB3}/envio", headers=e.h("ci"))).status_code == 403
    with pytest.raises(DatosRechazados) as negado:
        await e.repo("ci").enviar_formulacion(HB3)
    assert str(negado.value) == SOLO_LA_DEPENDENCIA_ENVIA
    # la dependencia no revisa (ruta y base)
    revision = {"estado": "validado", "observacion": ""}
    assert (
        await e.cliente.post(f"{API}/hallazgos/{HB1}/revision", json=revision, headers=e.h("secA"))
    ).status_code == 403
    with pytest.raises(DatosRechazados) as negado:
        await e.repo("secA").revisar_formulacion(HB1, "validado", "")
    assert str(negado.value) == SOLO_CI_REVISA
    # devolver exige observación
    r = await e.cliente.post(
        f"{API}/hallazgos/{HB1}/revision", json={"estado": "devuelto", "observacion": "no"}, headers=e.h("ci")
    )
    _error(r, 422, DEVOLVER_CON_OBSERVACION)
    obs = "Ajustar la causa raíz con evidencia"
    r = await e.cliente.post(
        f"{API}/hallazgos/{HB1}/revision", json={"estado": "devuelto", "observacion": obs}, headers=e.h("ci")
    )
    assert r.status_code == 204, r.text
    fila = await e.fila("pm_hallazgos", HB1)
    assert fila is not None
    assert (fila["formulacion_estado"], fila["formulacion_obs"]) == ("devuelto", obs)


async def test_nadie_valida_lo_que_el_mismo_envio_h3a(e: Entorno) -> None:
    assert (await e.cliente.post(f"{API}/hallazgos/{HB2}/envio", headers=e.h("admin"))).status_code == 204
    revision = {"estado": "validado", "observacion": ""}
    _error(
        await e.cliente.post(f"{API}/hallazgos/{HB2}/revision", json=revision, headers=e.h("admin")), 422, NO_LO_PROPIO
    )
    assert (await e.fila("pm_hallazgos", HB2) or {})["formulacion_estado"] == "enviado"
    r = await e.cliente.post(f"{API}/hallazgos/{HB2}/revision", json=revision, headers=e.h("ci"))
    assert r.status_code == 204, r.text
    fila = await e.fila("pm_hallazgos", HB2)
    assert fila is not None
    assert fila["formulacion_estado"] == "validado"
    assert fila["formulacion_revisado_por"] == "ci.ficticio@ficticio.test"


# --- SIA (pm_marcar_sia, 28:323-342) ----------------------------------------------------------------------------------


async def test_cargue_en_el_sia(e: Entorno) -> None:
    _error(await e.cliente.post(f"{API}/{PS}/sia", json={"fecha": "2099-01-01"}, headers=e.h("secA")), 422, FECHA_SIA)
    r = await e.cliente.post(f"{API}/{PS}/sia", json={"fecha": "2026-03-01"}, headers=e.h("secA"))
    assert (r.status_code, r.json()) == (200, {"hallazgos": 1}), r.text
    assert (await e.fila("pm_hallazgos", HSA) or {})["sia_cargado_at"] == "2026-03-01"
    assert (await e.fila("pm_hallazgos", HSB) or {})["sia_cargado_at"] is None  # el de B no lo toca la dependencia A
    r = await e.cliente.post(f"{API}/{PS}/sia", json={"fecha": "2026-03-02"}, headers=e.h("ci"))
    assert (r.status_code, r.json()) == (200, {"hallazgos": 2}), r.text
    assert (
        await e.cliente.post(f"{API}/{PS}/sia", json={"fecha": "2026-03-02"}, headers=e.h("alcalde"))
    ).status_code == 403
