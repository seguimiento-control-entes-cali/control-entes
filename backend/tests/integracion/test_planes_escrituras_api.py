"""B-36, parte 2 (escrituras de ``planes``) de punta a punta contra PostgreSQL de PRUEBA, con la lista blanca de SQL
ENCENDIDA y en una base APARTE (``ce_planes_esc_<aleatorio>``) para no cambiar los datos de las demás pruebas.

La BASE decide (políticas de 28 y 39, disparadores de 13, 28 y 40): aquí se comprueba que el backend escribe como el
usuario, que la base niega lo que debe con su texto y que el backend traduce bien. Datos ficticios propios (además de
``preparar_bd._datos_ficticios``), sembrados con ``pm.interno`` SOLO en la conexión de preparación:

* PF (formulación): HA1 de la dependencia A en borrador con la acción AA1; HE enviado con AE; HV validado con AV;
  HD (sin dependencia) con AD, para borrar en cascada;
* PS (formulación): HS en borrador con AS (para H1, suscribir solo con todo validado);
* PX: acción AX con un avance que reportó el secretario de A (no se puede eliminar el plan);
* PE: plan vacío (se puede eliminar).
"""

from __future__ import annotations

import json
import secrets
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlsplit

import asyncpg
import httpx2
import pytest

from control_entes.core.almacen import AlmacenEnMemoria
from control_entes.core.bd import crear_pool
from control_entes.main import crear_app
from control_entes.modules.planes.dominio.escrituras import (
    MENSAJE_ACCION_AJENA,
    MENSAJE_CONFLICTO,
    MENSAJE_FECHAS_ACCION,
    MENSAJE_HALLAZGO_REPETIDO,
    MENSAJE_NO_EXISTE,
    MENSAJE_SIN_PERMISO,
)
from control_entes.modules.planes.dominio.modelos import MENSAJE_PLAN_NO_EXISTE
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


def _correo(clave: str) -> str:
    """El correo de la cuenta ficticia (``preparar_bd.py``, auth.users): lo anota el script 60 con el motivo."""
    return f"{clave.lower()}.ficticio@ficticio.test"


def _id(n: int) -> str:
    return f"00000000-0000-4000-8000-0000000{n:05x}"


PF, PS, PX, PE = _id(0x2001), _id(0x2002), _id(0x2003), _id(0x2004)
HA1, HE, HV, HD, HS, HX = _id(0x2101), _id(0x2102), _id(0x2103), _id(0x2104), _id(0x2105), _id(0x2106)
AA1, AE, AV, AD, AS, AX = _id(0x2201), _id(0x2202), _id(0x2203), _id(0x2204), _id(0x2205), _id(0x2206)
INEXISTENTE = _id(0xFFFFF)

# Textos de la base (scripts 13, 19, 28 y 40), tal cual.
YA_ENVIADO = "El hallazgo ya fue enviado a Control Interno o validado: no se puede modificar"  # 40:159
DEPENDENCIA_FIJA = (  # scripts 50 y 55
    "La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o"
    " devuelto"
)
CAUSA_DE_LA_DEPENDENCIA = "El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve"
ACCIONES_DE_LA_DEPENDENCIA = "Las acciones las formula la dependencia; Control Interno las valida o las devuelve"
PLAN_NUEVO_EN_EJECUCION = (
    "Un plan nuevo empieza en formulación. Para registrar un plan ya suscrito use «Importar Excel»."  # 40:399
)
PLAN_CON_AVANCES = "El plan tiene avances reportados por las dependencias: no se puede eliminar"  # 19:159
# Script 60: el borrado y el cierre con usuario llevan motivo
MOTIVO_ELIMINAR = "Escriba el motivo de la eliminación (mínimo 10 caracteres)"
# La guarda de la tabla (DELETE o PUT de siempre) agrega cómo salir del paso; la función con motivo, no.
RECARGUE = ". Si la pantalla no lo pide, recargue la aplicación."
MOTIVO_ELIMINAR_GUARDA = MOTIVO_ELIMINAR + RECARGUE
MOTIVO_CIERRE = "Escriba el motivo del cierre del plan (mínimo 10 caracteres)" + RECARGUE
MOTIVO = {"motivo": "Registro ficticio creado por error en la prueba"}


@dataclass(frozen=True, slots=True)
class BaseEscrituras:
    nombre: str
    url_admin: str
    url_app: str
    cuentas: dict[str, Cuenta]


async def _sembrar(con: asyncpg.Connection[asyncpg.Record], cuentas: dict[str, Cuenta]) -> None:
    dep_a = cuentas["secA"].dependencia_id
    await con.execute("select set_config('pm.interno', '1', false)")
    await con.execute(
        "insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values"
        " ($1::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p2 · PF', '2026-02-01', 'formulacion'),"
        " ($2::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p2 · PS', '2026-02-01', 'formulacion'),"
        " ($3::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p2 · PX', '2026-02-01', 'en_ejecucion'),"
        " ($4::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p2 · PE', '2026-02-01', 'formulacion')",
        PF,
        PS,
        PX,
        PE,
    )
    await con.execute(
        "insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, formulacion_estado, orden)"
        " values ($1::uuid, $7::uuid, '1', 'PRUEBA · hallazgo en borrador', $10, 'borrador', 1),"
        " ($2::uuid, $7::uuid, '2', 'PRUEBA · hallazgo enviado', $10, 'enviado', 2),"
        " ($3::uuid, $7::uuid, '3', 'PRUEBA · hallazgo validado', $10, 'validado', 3),"
        " ($4::uuid, $7::uuid, '4', 'PRUEBA · hallazgo para borrar', null, 'borrador', 4),"
        " ($5::uuid, $8::uuid, 'S1', 'PRUEBA · hallazgo por suscribir', $10, 'borrador', 1),"
        " ($6::uuid, $9::uuid, 'X1', 'PRUEBA · hallazgo con avance', $10, 'validado', 1)",
        HA1,
        HE,
        HV,
        HD,
        HS,
        HX,
        PF,
        PS,
        PX,
        dep_a,
    )
    await con.execute(
        "insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)"
        " values ($1::uuid, $7::uuid, $8::uuid, $14, 'PRUEBA · acción en borrador', '2026-02-01', '2026-06-30'),"
        " ($2::uuid, $7::uuid, $9::uuid, $14, 'PRUEBA · acción enviada', '2026-02-01', '2026-06-30'),"
        " ($3::uuid, $7::uuid, $10::uuid, $14, 'PRUEBA · acción validada', '2026-02-01', '2026-06-30'),"
        " ($4::uuid, $7::uuid, $11::uuid, null, 'PRUEBA · acción para borrar', '2026-02-01', '2026-06-30'),"
        " ($5::uuid, $12::uuid, $15::uuid, $14, 'PRUEBA · acción por suscribir', '2026-02-01', '2026-06-30'),"
        " ($6::uuid, $13::uuid, $16::uuid, $14, 'PRUEBA · acción con avance', '2026-02-01', '2026-06-30')",
        AA1,
        AE,
        AV,
        AD,
        AS,
        AX,
        PF,
        HA1,
        HE,
        HV,
        HD,
        PS,
        PX,
        dep_a,
        HS,
        HX,
    )
    await con.execute(
        "insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,"
        " reportado_por) values ($1::uuid, $2::uuid, $3, '2026-06-30', 10, 'PRUEBA · avance reportado', $4::uuid)",
        AX,
        PX,
        dep_a,
        cuentas["secA"].id,
    )
    await con.execute("select set_config('pm.interno', '', false)")


async def _crear_base(base: BaseDePrueba) -> BaseEscrituras:
    clave = urlsplit(base.url_app).password
    assert clave
    nombre = "ce_planes_esc_" + secrets.token_hex(6)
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
    return BaseEscrituras(nombre, url_admin, url_para(base.url_admin_servidor, nombre, "ce_app", clave), cuentas)


@pytest.fixture(scope="module")
def base_escrituras(base: BaseDePrueba) -> Iterator[BaseEscrituras]:
    creada = ejecutar(_crear_base(base))
    try:
        yield creada
    finally:
        ejecutar(_borrar_base(base.url_admin_servidor, creada.nombre))


@dataclass(frozen=True, slots=True)
class Entorno:
    cliente: httpx2.AsyncClient
    base: BaseEscrituras

    def h(self, clave: str) -> dict[str, str]:
        return cabecera(token_de(self.base.cuentas[clave].id, "aal2"))

    async def fila(self, tabla: str, registro: str) -> dict[str, Any] | None:
        """La fila tal como está en la base (leída como dueño, sin RLS), en JSON."""
        con = await asyncpg.connect(self.base.url_admin)
        try:
            texto = await con.fetchval(
                f"select to_jsonb(t)::text from public.{tabla} t where t.id = $1::uuid",  # noqa: S608 - tabla fija
                registro,
            )
        finally:
            await con.close()
        return None if texto is None else dict(json.loads(texto))

    async def motivos(self, registro: str) -> list[tuple[str, str, str]]:
        """Script 60: (tabla, motivo, correo) de lo anotado en pm_motivos para ese registro (como dueño, sin RLS)."""
        con = await asyncpg.connect(self.base.url_admin)
        try:
            filas = await con.fetch(
                "select tabla, motivo, usuario_email from public.pm_motivos where registro_id = $1 order by id",
                registro,
            )
        finally:
            await con.close()
        return [(f["tabla"], f["motivo"], f["usuario_email"]) for f in filas]

    async def auditoria(self) -> int:
        con = await asyncpg.connect(self.base.url_admin)
        try:
            return int(await con.fetchval("select count(*) from public.audit_log"))
        finally:
            await con.close()

    async def interno(self, sql: str, *argumentos: object) -> None:
        """Simula lo que hacen las funciones del módulo (enviar, validar) con ``pm.interno``, en la preparación."""
        con = await asyncpg.connect(self.base.url_admin)
        try:
            async with con.transaction():
                await con.execute("select set_config('pm.interno', '1', true)")
                await con.execute(sql, *argumentos)
        finally:
            await con.close()


@pytest.fixture
async def e(base_escrituras: BaseEscrituras, sql_revisado_como_en_produccion: None) -> AsyncIterator[Entorno]:
    pool = await crear_pool(base_escrituras.url_app, min_size=1, max_size=1)
    try:
        app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), pool=pool, almacen=AlmacenEnMemoria())
        transporte = httpx2.ASGITransport(app=app)
        async with httpx2.AsyncClient(transport=transporte, base_url="http://backend.prueba") as cliente:
            yield Entorno(cliente, base_escrituras)
    finally:
        await pool.close()


def _plan(**cambios: Any) -> dict[str, Any]:
    return {
        "formato": "PM_01_CGSC",
        "contraloria": "Contraloría General de Santiago de Cali",
        "ejercicio": "PRUEBA · plan creado por la API",
        "tipo_ejercicio": "",
        "fecha_suscripcion": "2026-03-01",
        "vigencia_pvcft": "",
        "periodo_auditado": "",
        "modalidad": "",
        "nit": "",
        "numero_informe": "",
        "fecha_informe": None,
        "radicado_orfeo": "",
        "estado": "formulacion",
        "resolucion": "",
        "fecha_radicacion_informe": None,
        "direccion_tecnica": "",
        "requerimiento_id": None,
        "entidad": "Distrito Especial de Santiago de Cali",
        "representante_legal": "",
        "ordenador_gasto": "",
        "observaciones": "",
        **cambios,
    }


def _hallazgo(**cambios: Any) -> dict[str, Any]:
    return {
        "plan_id": PF,
        "numero": "9",
        "descripcion": "PRUEBA · hallazgo creado por la API",
        "causa": "",
        "efecto": "",
        "connotaciones": ["administrativa"],
        "cuantia": None,
        "macroproceso": "",
        "dependencia_id": None,
        "orden": 9,
        **cambios,
    }


def _accion(**cambios: Any) -> dict[str, Any]:
    return {
        "plan_id": PF,
        "hallazgo_id": HA1,
        "accion": "PRUEBA · acción creada por la API",
        "proposito": "",
        "actividad": "",
        "meta": "",
        "unidad_medida": "Porcentaje",
        "cantidad": 100,
        "fecha_inicio": "2026-03-01",
        "fecha_fin": "2026-08-31",
        "dependencia_id": None,
        "responsable": "",
        "fuente_verificacion": "",
        "lugar_verificacion": "",
        "orden": 9,
        **cambios,
    }


def _traslado(**cambios: Any) -> dict[str, Any]:
    return {
        "plan_id": PF,
        "hallazgo_id": HA1,
        "tipo": "fiscal",
        "estado": "trasladado",
        "destino": "Contraloría ficticia",
        "radicado": "",
        "fecha": "2026-03-02",
        "observaciones": "",
        **cambios,
    }


def _error(r: httpx2.Response, estado: int, texto: str) -> None:
    assert r.status_code == estado, r.text
    assert r.json()["detail"] == texto, r.text


# --- sesión y cuenta --------------------------------------------------------------------------------------------------


async def test_sin_sesion_401_e_inactivo_403(e: Entorno) -> None:
    assert (await e.cliente.post(f"{API}/traslados", json=_traslado())).status_code == 401
    r = await e.cliente.put(f"{API}/hallazgos/{HA1}", json={"causa_raiz": "x"}, headers=e.h("inactivo"))
    assert r.status_code == 403
    assert (await e.fila("pm_hallazgos", HA1) or {})["causa_raiz"] == ""


# --- plan -------------------------------------------------------------------------------------------------------------


async def test_admin_crea_un_plan_en_formulacion_y_la_auditoria_la_escribe_la_base(e: Entorno) -> None:
    antes = await e.auditoria()
    r = await e.cliente.post(f"{API}", json=_plan(), headers=e.h("admin"))
    assert r.status_code == 201, r.text
    fila = await e.fila("pm_planes", r.json()["id"])
    assert fila is not None
    assert (fila["estado"], fila["created_by"]) == ("formulacion", e.base.cuentas["admin"].id)
    assert fila["ejercicio"] == "PRUEBA · plan creado por la API"
    assert await e.auditoria() == antes + 1  # una fila: la del disparador; el backend no escribe en audit_log


async def test_un_plan_nuevo_no_nace_en_ejecucion_h1(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}", json=_plan(estado="en_ejecucion"), headers=e.h("ci"))
    _error(r, 422, PLAN_NUEVO_EN_EJECUCION)


async def test_la_dependencia_no_crea_ni_cambia_planes(e: Entorno) -> None:
    assert (await e.cliente.post(f"{API}", json=_plan(), headers=e.h("secA"))).status_code == 403
    r = await e.cliente.put(f"{API}/{PF}", json={"observaciones": "x"}, headers=e.h("enlA"))
    assert r.status_code == 403


async def test_suscribir_solo_con_todo_validado_h1(e: Entorno) -> None:
    r = await e.cliente.put(
        f"{API}/{PS}", json={"estado": "en_ejecucion", "fecha_suscripcion": "2026-04-01"}, headers=e.h("ci")
    )
    _error(r, 422, "Faltan 1 hallazgo(s) por validar por Control Interno: S1.")
    assert (await e.fila("pm_planes", PS) or {})["estado"] == "formulacion"
    await e.interno("update public.pm_hallazgos set formulacion_estado = 'validado' where id = $1::uuid", HS)
    # Script 43: con H1 cumplida, la base pide nombre y cargo de quien firmó (mensaje de la base, 422)
    r = await e.cliente.put(
        f"{API}/{PS}", json={"estado": "en_ejecucion", "fecha_suscripcion": "2026-04-01"}, headers=e.h("ci")
    )
    _error(r, 422, "Indique el nombre de quien firmó el plan (representante legal o su delegado)")
    assert (await e.fila("pm_planes", PS) or {})["estado"] == "formulacion"
    firmante = {
        "estado": "en_ejecucion",
        "fecha_suscripcion": "2026-04-01",
        "suscrito_nombre": " Nombre Ficticio del Alcalde ",
        "suscrito_cargo": "Alcalde Distrital de Santiago de Cali",
    }
    # Script 51: el PM_01 lleva también la firma del ordenador del gasto y el plan firmado que carga la dependencia
    r = await e.cliente.put(f"{API}/{PS}", json=firmante, headers=e.h("ci"))
    _error(r, 422, "Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)")
    await e.interno("update public.pm_planes set ordenador_gasto = 'Ordenador Ficticio' where id = $1::uuid", PS)
    r = await e.cliente.put(f"{API}/{PS}", json=firmante, headers=e.h("ci"))
    _error(
        r,
        422,
        "Falta el plan firmado (PDF con las dos firmas): la dependencia debe cargarlo antes de registrar la "
        "suscripción",
    )
    assert (await e.fila("pm_planes", PS) or {})["estado"] == "formulacion"
    # Lo que hace pm_cargar_plan_firmado (el backend aún no tiene esa ruta): PDF del depósito «archivo» y su documento
    doc, ruta, sec_a = _id(0x2051), f"{PS}/plan_firmado_1.pdf", e.base.cuentas["secA"].id
    await e.interno(
        "insert into storage.objects (bucket_id, name, owner) values ('archivo', $1, $2::uuid)", ruta, sec_a
    )
    await e.interno(
        "insert into public.archivo_documentos (id, plan_id, tipo, nombre, path, mime, tamano, sha256, subido_por)"
        " values ($1::uuid, $2::uuid, 'soporte', 'Plan de mejoramiento firmado.pdf', $3, 'application/pdf', 10,"
        " repeat('a', 64), $4::uuid)",
        doc,
        PS,
        ruta,
        sec_a,
    )
    await e.interno("update public.pm_planes set plan_firmado_doc_id = $1::uuid where id = $2::uuid", doc, PS)
    r = await e.cliente.put(f"{API}/{PS}", json=firmante, headers=e.h("ci"))
    assert (r.status_code, r.json()) == (200, {"id": PS}), r.text
    fila = await e.fila("pm_planes", PS)
    assert fila is not None
    assert (fila["estado"], fila["fecha_suscripcion"]) == ("en_ejecucion", "2026-04-01")
    # la base recorta los espacios y anota quién registró (Control Interno) y cuándo; el navegador no los escribe
    assert (fila["suscrito_nombre"], fila["suscrito_cargo"]) == (
        "Nombre Ficticio del Alcalde",
        "Alcalde Distrital de Santiago de Cali",
    )
    assert fila["suscripcion_registrada_uid"] == e.base.cuentas["ci"].id
    assert fila["suscripcion_registrada_at"] is not None
    assert fila["ejercicio"] == "PRUEBA B-36 p2 · PS"  # lo que no llegó no cambia


async def test_evaluacion_de_la_contraloria_y_nulos_explicitos(e: Entorno) -> None:
    r = await e.cliente.put(
        f"{API}/{PF}", json={"puntaje_cgsc": 87.35, "eval_cgsc_fecha": "2026-05-01"}, headers=e.h("ci")
    )
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_planes", PF)
    assert fila is not None
    assert (fila["puntaje_cgsc"], fila["eval_cgsc_fecha"]) == (87.35, "2026-05-01")
    r = await e.cliente.put(f"{API}/{PF}", json={"eval_cgsc_fecha": None}, headers=e.h("ci"))
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_planes", PF)
    assert fila is not None
    assert (fila["puntaje_cgsc"], fila["eval_cgsc_fecha"]) == (87.35, None)
    r = await e.cliente.put(f"{API}/{PF}", json={"ejercicio": None}, headers=e.h("ci"))
    _error(r, 422, "El campo ejercicio no puede quedar vacío")


async def test_actualizar_o_borrar_lo_que_no_existe_es_404(e: Entorno) -> None:
    _error(
        await e.cliente.put(f"{API}/{INEXISTENTE}", json={"nit": "1"}, headers=e.h("admin")),
        404,
        MENSAJE_NO_EXISTE,
    )
    _error(await e.cliente.delete(f"{API}/hallazgos/{INEXISTENTE}", headers=e.h("ci")), 404, MENSAJE_NO_EXISTE)
    _error(await e.cliente.delete(f"{API}/{INEXISTENTE}", headers=e.h("admin")), 404, MENSAJE_PLAN_NO_EXISTE)


# --- hallazgo ---------------------------------------------------------------------------------------------------------


async def test_numero_de_hallazgo_repetido_es_409_con_el_texto_de_la_3_0(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}/hallazgos", json=_hallazgo(numero="1"), headers=e.h("ci"))
    _error(r, 409, MENSAJE_HALLAZGO_REPETIDO)


async def test_control_interno_crea_un_hallazgo_que_nace_en_borrador_sin_causa(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}/hallazgos", json=_hallazgo(numero="CI-1"), headers=e.h("ci"))
    assert r.status_code == 201, r.text
    fila = await e.fila("pm_hallazgos", r.json()["id"])
    assert fila is not None
    assert (fila["formulacion_estado"], fila["causa_metodo"], fila["orden"]) == ("borrador", "", 9)


@pytest.mark.parametrize("rol", ["ci", "admin"])
async def test_se_crea_con_dependencia_y_esa_dependencia_lo_formula_y_lo_envia(e: Entorno, rol: str) -> None:
    dep_a = e.base.cuentas["secA"].dependencia_id
    r = await e.cliente.post(
        f"{API}/hallazgos", json=_hallazgo(numero=f"DEP-{rol}", dependencia_id=dep_a), headers=e.h(rol)
    )
    assert r.status_code == 201, r.text
    await _formular_y_enviar(e, r.json()["id"], dep_a)


async def _formular_y_enviar(e: Entorno, hallazgo: str, dep: int | None) -> None:
    """Lo que hace la dependencia A: análisis de causa, una acción y el envío a Control Interno."""
    cuerpo = {"causa_metodo": "cinco_porques", "causa_raiz": "Causa raíz ficticia", "causa_detalle": {}}
    r = await e.cliente.put(f"{API}/hallazgos/{hallazgo}", json=cuerpo, headers=e.h("enlA"))
    assert r.status_code == 200, r.text
    r = await e.cliente.post(
        f"{API}/acciones", json=_accion(hallazgo_id=hallazgo, dependencia_id=dep), headers=e.h("enlA")
    )
    assert r.status_code == 201, r.text
    r = await e.cliente.post(f"{API}/hallazgos/{hallazgo}/envio", headers=e.h("enlA"))
    assert r.status_code in (200, 204), r.text
    fila = await e.fila("pm_hallazgos", hallazgo)
    assert fila is not None
    assert (fila["dependencia_id"], fila["formulacion_estado"]) == (dep, "enviado")


async def test_hallazgo_sin_dependencia_no_se_formula_hasta_que_control_interno_la_asigna(e: Entorno) -> None:
    dep_a = e.base.cuentas["secA"].dependencia_id
    r = await e.cliente.post(f"{API}/hallazgos", json=_hallazgo(numero="SIN-DEP"), headers=e.h("ci"))
    assert r.status_code == 201, r.text
    nuevo = r.json()["id"]
    accion = _accion(hallazgo_id=nuevo, dependencia_id=dep_a)
    assert (await e.cliente.put(f"{API}/hallazgos/{nuevo}", json={"causa_raiz": "x"}, headers=e.h("enlA"))).is_error
    assert (await e.cliente.post(f"{API}/acciones", json=accion, headers=e.h("enlA"))).is_error
    r = await e.cliente.put(f"{API}/hallazgos/{nuevo}", json={"dependencia_id": dep_a}, headers=e.h("ci"))
    assert r.status_code == 200, r.text
    await _formular_y_enviar(e, nuevo, dep_a)
    # enviado: ya no se cambia
    r = await e.cliente.put(f"{API}/hallazgos/{nuevo}", json={"dependencia_id": None}, headers=e.h("ci"))
    _error(r, 422, DEPENDENCIA_FIJA)


@pytest.mark.parametrize("rol", ["ci", "admin"])
async def test_la_dependencia_de_un_hallazgo_validado_solo_se_completa(e: Entorno, rol: str) -> None:
    """Script 55: si ya la tiene no se cambia; si le falta (lo importado ya suscrito), se completa una vez."""
    dep_a = e.base.cuentas["secA"].dependencia_id
    dep_b = e.base.cuentas["secB"].dependencia_id
    ruta = f"{API}/hallazgos/{HX}"
    r = await e.cliente.put(f"{API}/hallazgos/{HV}", json={"dependencia_id": None}, headers=e.h(rol))
    _error(r, 422, DEPENDENCIA_FIJA)
    await e.interno("update public.pm_hallazgos set dependencia_id = null where id = $1::uuid", HX)
    try:
        # la dependencia no se la asigna a sí misma, ni sirve una sin acciones, ni cambiar otro dato
        sin_dependencia = await e.fila("pm_hallazgos", HX)
        assert (await e.cliente.put(ruta, json={"dependencia_id": dep_a}, headers=e.h("secA"))).is_error
        r = await e.cliente.put(ruta, json={"dependencia_id": dep_b}, headers=e.h(rol))
        _error(r, 422, "La dependencia del hallazgo validado debe ser una de las que tienen acciones en él")
        r = await e.cliente.put(ruta, json={"dependencia_id": dep_a, "descripcion": "Otro texto"}, headers=e.h(rol))
        _error(
            r,
            422,
            "El hallazgo ya está validado: complete solo la dependencia, sin cambiar otro dato en el mismo guardado",
        )
        assert await e.fila("pm_hallazgos", HX) == sin_dependencia
        r = await e.cliente.put(ruta, json={"dependencia_id": dep_a}, headers=e.h(rol))
        assert r.status_code == 200, r.text
        fila = await e.fila("pm_hallazgos", HX)
        assert fila is not None
        assert (fila["dependencia_id"], fila["formulacion_estado"]) == (dep_a, "validado")
        r = await e.cliente.put(ruta, json={"dependencia_id": dep_b}, headers=e.h(rol))
        _error(r, 422, DEPENDENCIA_FIJA)
    finally:
        await e.interno(
            "update public.pm_hallazgos set dependencia_id = $2 where id = $1::uuid",
            HX,
            e.base.cuentas["secA"].dependencia_id,
        )


async def test_la_dependencia_no_cambia_la_dependencia_de_su_hallazgo(e: Entorno) -> None:
    antes = await e.fila("pm_hallazgos", HA1)
    r = await e.cliente.put(f"{API}/hallazgos/{HA1}", json={"dependencia_id": None}, headers=e.h("secA"))
    _error(r, 422, DEPENDENCIA_FIJA)
    assert await e.fila("pm_hallazgos", HA1) == antes


async def test_cambiar_la_dependencia_no_mueve_las_acciones_y_control_interno_las_pasa_aparte(e: Entorno) -> None:
    """La base no mueve las acciones sola: la 3.0 avisa y las pasa una por una (``dependencia_id`` de la acción)."""
    dep_a = e.base.cuentas["secA"].dependencia_id
    dep_b = e.base.cuentas["secB"].dependencia_id
    assert dep_a != dep_b
    r = await e.cliente.post(
        f"{API}/hallazgos", json=_hallazgo(numero="CAMBIA", dependencia_id=dep_b), headers=e.h("ci")
    )
    assert r.status_code == 201, r.text
    hallazgo = r.json()["id"]
    cuerpo = _accion(hallazgo_id=hallazgo, dependencia_id=dep_b)
    r = await e.cliente.post(f"{API}/acciones", json=cuerpo, headers=e.h("secB"))
    assert r.status_code == 201, r.text
    accion = r.json()["id"]
    r = await e.cliente.put(f"{API}/hallazgos/{hallazgo}", json={"dependencia_id": dep_a}, headers=e.h("ci"))
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_acciones", accion)
    assert fila is not None
    assert fila["dependencia_id"] == dep_b
    r = await e.cliente.put(f"{API}/acciones/{accion}", json={"meta": "Otra"}, headers=e.h("secA"))
    assert r.is_error, "la nueva dependencia no cambia la acción de la anterior"
    r = await e.cliente.put(f"{API}/acciones/{accion}", json={"dependencia_id": dep_a}, headers=e.h("ci"))
    assert r.status_code == 200, r.text
    r = await e.cliente.put(f"{API}/acciones/{accion}", json={"meta": "Otra"}, headers=e.h("secA"))
    assert r.status_code == 200, r.text


async def test_la_dependencia_no_crea_hallazgos(e: Entorno) -> None:
    assert (
        await e.cliente.post(f"{API}/hallazgos", json=_hallazgo(numero="D-1"), headers=e.h("secA"))
    ).status_code == 403


async def test_la_dependencia_formula_la_causa_de_su_hallazgo_en_borrador(e: Entorno) -> None:
    cuerpo = {"causa_metodo": "cinco_porques", "causa_raiz": "Causa raíz ficticia", "causa_detalle": {"porques": ["a"]}}
    r = await e.cliente.put(f"{API}/hallazgos/{HA1}", json=cuerpo, headers=e.h("enlA"))
    assert (r.status_code, r.json()) == (200, {"id": HA1}), r.text
    fila = await e.fila("pm_hallazgos", HA1)
    assert fila is not None
    assert (fila["causa_metodo"], fila["causa_raiz"], fila["causa_detalle"]) == (
        "cinco_porques",
        "Causa raíz ficticia",
        {"porques": ["a"]},
    )
    assert fila["descripcion"] == "PRUEBA · hallazgo en borrador"


@pytest.mark.parametrize(("hallazgo", "accion"), [(HE, AE), (HV, AV)], ids=["enviado", "validado"])
async def test_la_dependencia_no_cambia_causa_ni_acciones_de_un_hallazgo_enviado_o_validado(
    e: Entorno, hallazgo: str, accion: str
) -> None:
    antes_h, antes_a = await e.fila("pm_hallazgos", hallazgo), await e.fila("pm_acciones", accion)
    r = await e.cliente.put(f"{API}/hallazgos/{hallazgo}", json={"causa_raiz": "Otra causa"}, headers=e.h("secA"))
    _error(r, 422, YA_ENVIADO)
    r = await e.cliente.put(f"{API}/acciones/{accion}", json={"accion": "Otra acción ficticia"}, headers=e.h("secA"))
    _error(r, 403, MENSAJE_SIN_PERMISO)  # la ve, pero pm_acc_upd (28:250-256) no la deja cambiar
    _error(await e.cliente.delete(f"{API}/acciones/{accion}", headers=e.h("enlA")), 403, MENSAJE_SIN_PERMISO)
    assert await e.fila("pm_hallazgos", hallazgo) == antes_h
    assert await e.fila("pm_acciones", accion) == antes_a


async def test_el_super_administrador_no_cambia_la_formulacion(e: Entorno) -> None:
    r = await e.cliente.put(f"{API}/hallazgos/{HV}", json={"causa_raiz": "Causa del admin"}, headers=e.h("admin"))
    _error(r, 422, CAUSA_DE_LA_DEPENDENCIA)
    r = await e.cliente.put(f"{API}/acciones/{AV}", json={"accion": "Acción del admin"}, headers=e.h("admin"))
    _error(r, 422, ACCIONES_DE_LA_DEPENDENCIA)
    r = await e.cliente.post(f"{API}/acciones", json=_accion(), headers=e.h("admin"))
    _error(r, 422, ACCIONES_DE_LA_DEPENDENCIA)
    # el seguimiento sí (40:197-205); el plan es de la Res. 24.043 (20:46-56: PM_01_CGSC suscrito desde 2025), que
    # califica solo con 0 o 2: el 1 lo rechaza pm_calificacion_guard (20:59-73) y su texto llega tal cual
    r = await e.cliente.put(
        f"{API}/acciones/{AV}", json={"cal_cumplimiento": 2, "cal_efectividad": 1}, headers=e.h("admin")
    )
    _error(r, 422, "La Resolución 24.043 (artículo 12) califica cada acción solo con 0 (no cumple) o 2 (sí cumple)")
    r = await e.cliente.put(
        f"{API}/acciones/{AV}", json={"cal_cumplimiento": 2, "cal_efectividad": 0}, headers=e.h("admin")
    )
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_acciones", AV)
    assert fila is not None
    assert (fila["cal_cumplimiento"], fila["cal_efectividad"], fila["accion"]) == (2, 0, "PRUEBA · acción validada")


async def test_control_interno_observa_verifica_y_evalua_pero_no_formula(e: Entorno) -> None:
    cuerpo = {
        "obs_ci": "Ajustar la meta",
        "obs_ci_estado": "pendiente",
        "obs_ci_at": "2026-05-02T15:00:00.000Z",
        "daci_verificacion": "verificada",
        "daci_fecha": "2026-05-02",
        "daci_observacion": "",
        "daci_por": "ci@cali.gov.co",
    }
    r = await e.cliente.put(f"{API}/acciones/{AE}", json=cuerpo, headers=e.h("ci"))
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_acciones", AE)
    assert fila is not None
    assert (fila["obs_ci_estado"], fila["daci_verificacion"]) == ("pendiente", "verificada")
    r = await e.cliente.put(f"{API}/acciones/{AE}", json={"meta": "Otra meta"}, headers=e.h("ci"))
    _error(r, 422, "Control Interno no modifica la acción (meta): déjelo en la observación")
    r = await e.cliente.put(
        f"{API}/hallazgos/{HV}", json={"eval_cgsc": "efectiva", "eval_cgsc_obs": ""}, headers=e.h("ci")
    )
    assert r.status_code == 200, r.text


async def test_la_observacion_no_dispara_la_guarda_de_calificacion_si_no_se_califica(e: Entorno) -> None:
    """Validador B-36 p2 (paridad con la 3.0): ``trg_pm_calificacion_guard`` es ``before update of cal_cumplimiento,
    cal_efectividad`` (20:72) y mira el valor NUEVO, no si cambió (20:63). En la 3.0, ``update({obs_ci…})`` de PostgREST
    no nombra esas columnas y la guarda no se dispara. Si el backend las asignara a sí mismas en toda actualización, una
    acción calificada con 1 antes de que su plan pasara a la Res. 24.043 (p. ej. Control Interno cambia la resolución
    del plan) ya no admitiría ni la observación ni la verificación del DACI."""
    plan, hallazgo, accion = _id(0x2007), _id(0x2107), _id(0x2207)
    dep_a = e.base.cuentas["secA"].dependencia_id
    await e.interno(
        "insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado, resolucion)"
        " values ($1::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA validador · P7', '2026-02-01',"
        " 'en_ejecucion', '24.003')",
        plan,
    )
    await e.interno(
        "insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, formulacion_estado, orden)"
        " values ($1::uuid, $2::uuid, '7', 'PRUEBA · hallazgo calificado', $3, 'validado', 1)",
        hallazgo,
        plan,
        dep_a,
    )
    await e.interno(
        "insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin,"
        " cal_cumplimiento, cal_efectividad) values ($1::uuid, $2::uuid, $3::uuid, $4, 'PRUEBA · acción calificada',"
        " '2026-02-01', '2026-06-30', 1, 1)",
        accion,
        plan,
        hallazgo,
        dep_a,
    )
    await e.interno("update public.pm_planes set resolucion = '' where id = $1::uuid", plan)  # ahora es la 24.043
    cuerpo = {"obs_ci": "Observación ficticia", "obs_ci_estado": "pendiente", "obs_ci_at": "2026-05-02T15:00:00Z"}
    r = await e.cliente.put(f"{API}/acciones/{accion}", json=cuerpo, headers=e.h("ci"))
    assert (r.status_code, r.json()) == (200, {"id": accion}), r.text
    r = await e.cliente.put(f"{API}/acciones/{accion}", json={"daci_verificacion": "verificada"}, headers=e.h("ci"))
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_acciones", accion)
    assert fila is not None
    assert (fila["obs_ci"], fila["daci_verificacion"], fila["cal_cumplimiento"]) == (
        "Observación ficticia",
        "verificada",
        1,
    )
    # Si SÍ se califica, la guarda sigue actuando (la base decide)
    r = await e.cliente.put(f"{API}/acciones/{accion}", json={"cal_cumplimiento": 1}, headers=e.h("ci"))
    _error(r, 422, "La Resolución 24.043 (artículo 12) califica cada acción solo con 0 (no cumple) o 2 (sí cumple)")


async def test_otra_dependencia_no_escribe_lo_ajeno_y_no_lo_ve(e: Entorno) -> None:
    antes_h, antes_a = await e.fila("pm_hallazgos", HA1), await e.fila("pm_acciones", AA1)
    _error(
        await e.cliente.put(f"{API}/hallazgos/{HA1}", json={"causa": "x"}, headers=e.h("secB")), 404, MENSAJE_NO_EXISTE
    )
    _error(
        await e.cliente.put(f"{API}/acciones/{AA1}", json={"meta": "x"}, headers=e.h("secB")), 404, MENSAJE_NO_EXISTE
    )
    _error(await e.cliente.delete(f"{API}/acciones/{AA1}", headers=e.h("secB")), 404, MENSAJE_NO_EXISTE)
    r = await e.cliente.post(
        f"{API}/acciones", json=_accion(dependencia_id=e.base.cuentas["secB"].dependencia_id), headers=e.h("secB")
    )
    # No escribe. Lo frena primero pm_acciones_guard (13:128-130): su consulta del hallazgo corre con el RLS del
    # usuario, no ve el hallazgo ajeno y responde «La acción no corresponde al plan…»: se traduce como en la 3.0.
    _error(r, 422, MENSAJE_ACCION_AJENA)
    assert await e.fila("pm_hallazgos", HA1) == antes_h
    assert await e.fila("pm_acciones", AA1) == antes_a


async def test_control_interno_borra_un_hallazgo_con_sus_acciones(e: Entorno) -> None:
    # Script 60: sin motivo (DELETE de siempre o motivo corto) la base no lo borra
    _error(await e.cliente.delete(f"{API}/hallazgos/{HD}", headers=e.h("ci")), 422, MOTIVO_ELIMINAR_GUARDA)
    r = await e.cliente.post(f"{API}/hallazgos/{HD}/eliminacion", json={"motivo": "  corto  "}, headers=e.h("ci"))
    _error(r, 422, MOTIVO_ELIMINAR)
    assert await e.fila("pm_hallazgos", HD) is not None
    r = await e.cliente.post(f"{API}/hallazgos/{HD}/eliminacion", json=MOTIVO, headers=e.h("ci"))
    assert r.status_code == 204, r.text
    assert await e.fila("pm_hallazgos", HD) is None
    assert await e.fila("pm_acciones", AD) is None
    # El motivo queda anotado (también para la acción que se fue con su hallazgo), con quién lo escribió
    correo = _correo("ci")
    assert await e.motivos(HD) == [("pm_hallazgos", MOTIVO["motivo"], correo)]
    assert await e.motivos(AD) == [("pm_acciones", MOTIVO["motivo"], correo)]


# --- acción -----------------------------------------------------------------------------------------------------------


async def test_la_dependencia_crea_edita_y_borra_su_accion(e: Entorno) -> None:
    dep_a = e.base.cuentas["secA"].dependencia_id
    r = await e.cliente.post(f"{API}/acciones", json=_accion(dependencia_id=dep_a, cantidad=12.5), headers=e.h("secA"))
    assert r.status_code == 201, r.text
    nueva = r.json()["id"]
    fila = await e.fila("pm_acciones", nueva)
    assert fila is not None
    assert (fila["cantidad"], fila["avance"], fila["orden"]) == (12.5, 0, 9)
    r = await e.cliente.put(f"{API}/acciones/{nueva}", json={"meta": "Meta ficticia"}, headers=e.h("enlA"))
    assert r.status_code == 200, r.text
    r = await e.cliente.put(
        f"{API}/acciones/{nueva}", json={"obs_ci": "La dependencia no observa"}, headers=e.h("secA")
    )
    _error(r, 422, "La observación y la calificación de seguimiento las registra Control Interno")
    _error(await e.cliente.delete(f"{API}/acciones/{nueva}", headers=e.h("secA")), 422, MOTIVO_ELIMINAR_GUARDA)
    r = await e.cliente.post(f"{API}/acciones/{nueva}/eliminacion", json=MOTIVO, headers=e.h("secA"))
    assert r.status_code == 204, r.text
    assert await e.fila("pm_acciones", nueva) is None


async def test_fechas_de_la_accion_con_el_texto_de_la_3_0(e: Entorno) -> None:
    dep_a = e.base.cuentas["secA"].dependencia_id
    cuerpo = _accion(dependencia_id=dep_a, fecha_inicio="2026-08-31", fecha_fin="2026-03-01")
    _error(await e.cliente.post(f"{API}/acciones", json=cuerpo, headers=e.h("secA")), 422, MENSAJE_FECHAS_ACCION)


async def test_control_interno_no_crea_ni_borra_acciones(e: Entorno) -> None:
    _error(await e.cliente.post(f"{API}/acciones", json=_accion(), headers=e.h("ci")), 422, ACCIONES_DE_LA_DEPENDENCIA)
    assert (await e.cliente.delete(f"{API}/acciones/{AA1}", headers=e.h("ci"))).status_code == 403  # ruta (39:96-100)
    r = await e.cliente.post(f"{API}/acciones/{AA1}/eliminacion", json=MOTIVO, headers=e.h("ci"))
    assert r.status_code == 403  # script 60: los mismos roles que el DELETE


# --- traslado ---------------------------------------------------------------------------------------------------------


async def test_traslado_completo_por_control_interno(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}/traslados", json=_traslado(), headers=e.h("ci"))
    assert r.status_code == 201, r.text
    nuevo = r.json()["id"]
    r = await e.cliente.put(
        f"{API}/traslados/{nuevo}", json={"radicado": "2026-123", "fecha": None}, headers=e.h("admin")
    )
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_traslados", nuevo)
    assert fila is not None
    assert (fila["radicado"], fila["fecha"], fila["destino"]) == ("2026-123", None, "Contraloría ficticia")
    assert (await e.cliente.delete(f"{API}/traslados/{nuevo}", headers=e.h("secA"))).status_code == 403
    assert (await e.cliente.delete(f"{API}/traslados/{nuevo}", headers=e.h("ci"))).status_code == 204
    _error(await e.cliente.delete(f"{API}/traslados/{nuevo}", headers=e.h("ci")), 404, MENSAJE_NO_EXISTE)


async def test_un_traslado_de_un_plan_que_no_existe_es_422(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}/traslados", json=_traslado(plan_id=INEXISTENTE), headers=e.h("ci"))
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos"), r.text


# --- eliminar el plan -------------------------------------------------------------------------------------------------


async def test_eliminar_plan_con_la_funcion_del_modulo(e: Entorno) -> None:
    _error(await e.cliente.post(f"{API}/{PX}/eliminacion", json=MOTIVO, headers=e.h("ci")), 422, PLAN_CON_AVANCES)
    assert await e.fila("pm_planes", PX) is not None
    assert (await e.cliente.post(f"{API}/{PE}/eliminacion", json=MOTIVO, headers=e.h("secA"))).status_code == 403
    # Script 60: el DELETE de siempre (pm_eliminar_plan sin motivo) ya no borra
    _error(await e.cliente.delete(f"{API}/{PE}", headers=e.h("admin")), 422, MOTIVO_ELIMINAR_GUARDA)
    assert (await e.cliente.post(f"{API}/{PE}/eliminacion", json=MOTIVO, headers=e.h("admin"))).status_code == 204
    assert await e.fila("pm_planes", PE) is None
    assert await e.motivos(PE) == [("pm_planes", MOTIVO["motivo"], _correo("admin"))]
    r = await e.cliente.post(f"{API}/{PE}/eliminacion", json=MOTIVO, headers=e.h("admin"))
    _error(r, 404, MENSAJE_PLAN_NO_EXISTE)
    # La papelera (admin y Control Interno) muestra el motivo y quién lo escribió
    r = await e.cliente.get(f"{API}/papelera", headers=e.h("ci"))
    assert r.status_code == 200, r.text
    fila = next(x for x in r.json() if x["registro_id"] == PE)
    assert (fila["motivo"], fila["motivo_por"]) == (MOTIVO["motivo"], _correo("admin"))


async def test_cerrar_un_plan_exige_el_motivo_y_anota_quien(e: Entorno) -> None:
    # Script 60: Control Interno cierra (los mismos roles de siempre), pero con el motivo escrito
    _error(await e.cliente.put(f"{API}/{PF}", json={"estado": "cerrado"}, headers=e.h("ci")), 422, MOTIVO_CIERRE)
    r = await e.cliente.put(f"{API}/{PF}", json={"estado": "cerrado", "cierre_motivo": "corto"}, headers=e.h("ci"))
    _error(r, 422, MOTIVO_CIERRE)
    r = await e.cliente.put(
        f"{API}/{PF}", json={"estado": "cerrado", "cierre_motivo": " Todas las acciones cumplidas "}, headers=e.h("ci")
    )
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_planes", PF)
    assert fila is not None
    assert (fila["estado"], fila["cierre_motivo"], fila["cierre_por_email"]) == (
        "cerrado",
        "Todas las acciones cumplidas",
        _correo("ci"),
    )
    assert fila["cierre_por"] == e.base.cuentas["ci"].id
    assert fila["cierre_at"] is not None
    # Otra edición del plan cerrado no cambia el motivo
    r = await e.cliente.put(f"{API}/{PF}", json={"observaciones": "Nota posterior"}, headers=e.h("ci"))
    assert r.status_code == 200, r.text
    r = await e.cliente.put(f"{API}/{PF}", json={"cierre_motivo": "Otro motivo distinto"}, headers=e.h("ci"))
    _error(r, 422, "El motivo del cierre se escribe al cerrar el plan y no se cambia después")
    # La lectura trae quién cerró y por qué
    r = await e.cliente.get(f"{API}/{PF}", headers=e.h("ci"))
    assert r.status_code == 200, r.text
    assert r.json()["plan"]["cierre_motivo"] == "Todas las acciones cumplidas"
    # Reabrir lo deja como antes: sin motivo, sin quién y sin cuándo (el cierre anterior queda en la auditoría)
    r = await e.cliente.put(f"{API}/{PF}", json={"estado": "formulacion"}, headers=e.h("ci"))
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_planes", PF)
    assert fila is not None
    assert (fila["cierre_motivo"], fila["cierre_por"], fila["cierre_at"]) == (None, None, None)


# --- ediciones a la vez: la versión (PR #254, pendiente «antes de encender el grupo planes») ------------------------


async def _version(e: Entorno, tabla: str, registro: str) -> str:
    fila = await e.fila(tabla, registro)
    assert fila is not None
    return str(fila["updated_at"])


async def test_plan_con_la_version_vigente_se_guarda_y_con_una_vieja_es_409_sin_cambiar_nada(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}", json=_plan(ejercicio="PRUEBA · plan para la versión"), headers=e.h("admin"))
    assert r.status_code == 201, r.text
    plan = r.json()["id"]
    abierta = await _version(e, "pm_planes", plan)
    # Otra persona guarda primero con la versión vigente: pasa y la versión cambia
    r = await e.cliente.put(
        f"{API}/{plan}",
        params={"version": abierta},
        json={"observaciones": "Cambio de Control Interno"},
        headers=e.h("ci"),
    )
    assert r.status_code == 200, r.text
    assert await _version(e, "pm_planes", plan) != abierta
    antes = await e.fila("pm_planes", plan)
    auditoria = await e.auditoria()
    # El Super administrador guarda con la versión que abrió (ya vieja): no pisa el cambio de Control Interno
    r = await e.cliente.put(
        f"{API}/{plan}", params={"version": abierta}, json={"observaciones": "Cambio del admin"}, headers=e.h("admin")
    )
    _error(r, 409, MENSAJE_CONFLICTO)
    assert r.json()["codigo"] == "conflicto"
    assert await e.fila("pm_planes", plan) == antes
    assert await e.auditoria() == auditoria
    # Sin versión se guarda como siempre (datos viejos o pantallas que no la mandan)
    r = await e.cliente.put(f"{API}/{plan}", json={"observaciones": "Sin versión"}, headers=e.h("admin"))
    assert r.status_code == 200, r.text


async def test_hallazgo_y_accion_con_version_vieja_son_409(e: Entorno) -> None:
    # Control Interno corrige la descripción de un hallazgo propio de esta prueba con la versión vigente y luego con la
    # vieja (no se toca HV, que usan otras pruebas)
    r = await e.cliente.post(f"{API}/hallazgos", json=_hallazgo(numero="V1", orden=90), headers=e.h("ci"))
    assert r.status_code == 201, r.text
    hallazgo = r.json()["id"]
    abierta = await _version(e, "pm_hallazgos", hallazgo)
    r = await e.cliente.put(
        f"{API}/hallazgos/{hallazgo}",
        params={"version": abierta},
        json={"descripcion": "PRUEBA · descripción corregida"},
        headers=e.h("ci"),
    )
    assert r.status_code == 200, r.text
    r = await e.cliente.put(
        f"{API}/hallazgos/{hallazgo}",
        params={"version": abierta},
        json={"descripcion": "PRUEBA · otra"},
        headers=e.h("ci"),
    )
    _error(r, 409, MENSAJE_CONFLICTO)
    fila = await e.fila("pm_hallazgos", hallazgo)
    assert fila is not None
    assert fila["descripcion"] == "PRUEBA · descripción corregida"
    # La acción: la observación de Control Interno
    abierta = await _version(e, "pm_acciones", AE)
    r = await e.cliente.put(
        f"{API}/acciones/{AE}", params={"version": abierta}, json={"obs_ci": "Primera observación"}, headers=e.h("ci")
    )
    assert r.status_code == 200, r.text
    r = await e.cliente.put(
        f"{API}/acciones/{AE}", params={"version": abierta}, json={"obs_ci": "Segunda observación"}, headers=e.h("ci")
    )
    _error(r, 409, MENSAJE_CONFLICTO)
    fila = await e.fila("pm_acciones", AE)
    assert fila is not None
    assert fila["obs_ci"] == "Primera observación"


async def test_version_de_lo_que_no_existe_o_no_se_ve_es_404_y_mal_escrita_422(e: Entorno) -> None:
    version = await _version(e, "pm_acciones", AE)
    r = await e.cliente.put(
        f"{API}/acciones/{INEXISTENTE}", params={"version": version}, json={"obs_ci": "x"}, headers=e.h("ci")
    )
    _error(r, 404, MENSAJE_NO_EXISTE)
    # La otra dependencia no ve la acción: 404, sin revelar si la versión coincide
    r = await e.cliente.put(
        f"{API}/acciones/{AE}", params={"version": version}, json={"meta": "x"}, headers=e.h("secB")
    )
    _error(r, 404, MENSAJE_NO_EXISTE)
    r = await e.cliente.put(f"{API}/acciones/{AE}", params={"version": "ayer"}, json={"obs_ci": "x"}, headers=e.h("ci"))
    assert r.status_code == 422, r.text


async def test_version_vigente_sin_permiso_de_escritura_es_403_y_no_409(e: Entorno) -> None:
    # Validador del PR #286: la dependencia VE la acción validada (AV) con su versión vigente, pero pm_acc_upd
    # (28:250-256) no la deja cambiarla: 403 con el texto de siempre, NO el aviso de «otra persona» (la 3.0 directa a
    # Supabase hace lo mismo: con la versión igual cae en exigirFila, 'sin_permiso').
    antes = await e.fila("pm_acciones", AV)
    version = await _version(e, "pm_acciones", AV)
    r = await e.cliente.put(
        f"{API}/acciones/{AV}",
        params={"version": version},
        json={"accion": "Otra acción ficticia"},
        headers=e.h("secA"),
    )
    _error(r, 403, MENSAJE_SIN_PERMISO)
    assert await e.fila("pm_acciones", AV) == antes


async def test_la_version_que_entrega_el_backend_no_da_falso_409_ni_en_otra_zona(e: Entorno) -> None:
    # Validador del PR #286: la 3.0 manda la versión que LEYÓ (GET /planes/datos: texto de PostgREST, sin ceros a la
    # derecha en los microsegundos, shared/fechas.py). Con ese texto, y con la misma hora escrita en la zona de
    # Colombia, guarda (200); un microsegundo de diferencia ya es otra versión (409).
    r = await e.cliente.post(f"{API}", json=_plan(ejercicio="PRUEBA · versión leída"), headers=e.h("admin"))
    assert r.status_code == 201, r.text
    plan = r.json()["id"]
    # Microsegundos con ceros a la derecha (…120000): el caso en que el texto de la API y el de Python difieren
    con = await asyncpg.connect(e.base.url_admin)
    try:  # sin disparadores, solo para fijar la marca (el de updated_at la pondría en now())
        await con.execute("alter table public.pm_planes disable trigger user")
        await con.execute("update public.pm_planes set updated_at = '2026-12-20 15:30:12.12+00' where id = $1", plan)
        await con.execute("alter table public.pm_planes enable trigger user")
    finally:
        await con.close()
    leidos = await e.cliente.get(f"{API}/datos", headers=e.h("admin"))
    assert leidos.status_code == 200, leidos.text
    leida = next(p["updated_at"] for p in leidos.json()["planes"] if p["id"] == plan)
    assert leida == "2026-12-20T15:30:12.12+00:00"
    un_micro_antes = (datetime.fromisoformat(leida) - timedelta(microseconds=1)).isoformat()
    r = await e.cliente.put(
        f"{API}/{plan}", params={"version": un_micro_antes}, json={"observaciones": "x"}, headers=e.h("admin")
    )
    _error(r, 409, MENSAJE_CONFLICTO)
    # El texto recortado de la API («.12+00:00») es la misma versión: guarda
    r = await e.cliente.put(
        f"{API}/{plan}", params={"version": leida}, json={"observaciones": "API"}, headers=e.h("ci")
    )
    assert r.status_code == 200, r.text
    # La misma hora escrita en la zona de Colombia también es la misma versión
    planes = (await e.cliente.get(f"{API}/datos", headers=e.h("admin"))).json()["planes"]
    leida = next(p["updated_at"] for p in planes if p["id"] == plan)
    en_colombia = datetime.fromisoformat(leida).astimezone(timezone(timedelta(hours=-5))).isoformat()
    assert en_colombia.endswith("-05:00")
    r = await e.cliente.put(
        f"{API}/{plan}", params={"version": en_colombia}, json={"observaciones": "Colombia"}, headers=e.h("admin")
    )
    assert r.status_code == 200, r.text
    fila = await e.fila("pm_planes", plan)
    assert fila is not None
    assert fila["observaciones"] == "Colombia"


# --- script 60: un plan que se crea ya «Cerrado» (la 3.0 manda el motivo también al crear) ------------------------


async def test_crear_un_plan_cerrado_pide_el_motivo_y_lo_guarda_como_en_supabase(e: Entorno) -> None:
    # Sin motivo: la base lo niega también en el insert (60:119), con su texto
    r = await e.cliente.post(f"{API}", json=_plan(estado="cerrado"), headers=e.h("ci"))
    _error(r, 422, MOTIVO_CIERRE)
    # Con motivo: antes el backend respondía 422 de contrato (campo no admitido) y la 3.0 volvía a Supabase
    r = await e.cliente.post(
        f"{API}",
        json=_plan(estado="cerrado", ejercicio="PRUEBA · plan creado cerrado", cierre_motivo=" Cerrado por la CGSC "),
        headers=e.h("ci"),
    )
    assert r.status_code == 201, r.text
    fila = await e.fila("pm_planes", r.json()["id"])
    assert fila is not None
    assert (fila["estado"], fila["cierre_motivo"], fila["cierre_por_email"]) == (
        "cerrado",
        "Cerrado por la CGSC",
        _correo("ci"),
    )
    # Un plan nuevo sin cerrar no lleva motivo (queda nulo, el valor por defecto)
    r = await e.cliente.post(f"{API}", json=_plan(ejercicio="PRUEBA · plan sin cierre"), headers=e.h("ci"))
    assert r.status_code == 201, r.text
    fila = await e.fila("pm_planes", r.json()["id"])
    assert fila is not None
    assert fila["cierre_motivo"] is None
