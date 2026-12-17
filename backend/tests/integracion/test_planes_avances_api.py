"""B-36, parte 3 (avances y documentos de ``planes``) de punta a punta contra PostgreSQL de PRUEBA, con la lista blanca
de SQL ENCENDIDA, en una base APARTE (``ce_planes_av_<aleatorio>``) y con Storage simulado sobre esa base
(``storage_en_base_local.StorageEnBaseLocal``: las políticas RLS REALES de ``storage.objects`` de los scripts 01, 20,
29, 39 y 46, con los bytes en memoria).

La BASE decide (``pm_reportar_avance`` del 47, ``pm_revisar_avance`` del 40, políticas de ``archivo_documentos`` y de
los depósitos). Datos ficticios propios (sembrados con ``pm.interno`` SOLO en la conexión de preparación):

* PE (en ejecución): hallazgo HV validado de la dependencia A con las acciones AV1..AV5 de A; hallazgo HE enviado (sin
  validar) con la acción AE de A; la acción AR con un avance que reportó (antes del 40) la cuenta de Control Interno y
  la acción AQ con un avance que reportó el secretario de A;
* PF (formulación): la acción AF de A;
* PB (en ejecución): hallazgo y acción AB de la dependencia B.
"""

from __future__ import annotations

import hashlib
import json
import re
import secrets
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any
from urllib.parse import urlsplit

import asyncpg
import httpx2
import pytest

from control_entes.core.almacen import AlmacenNoDisponible
from control_entes.core.bd import crear_pool
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.main import crear_app
from control_entes.modules.planes.dominio.avances_documentos import (
    MENSAJE_ACCION_NO_EXISTE,
    MENSAJE_ARCHIVO_NO_EXISTE,
    MENSAJE_AVANCE_NO_EXISTE,
    MENSAJE_AVANCE_PENDIENTE,
    MENSAJE_DEVOLUCION,
    MENSAJE_DOCUMENTO_NO_EXISTE,
    MENSAJE_HALLAZGO_SIN_VALIDAR,
    MENSAJE_PDF_GRANDE,
    MENSAJE_PDF_INVALIDO,
    MENSAJE_PLAN_EN_FORMULACION,
    MENSAJE_PURGA_INCOMPLETA,
    MENSAJE_SOLO_EN_PAPELERA,
    AvanceRecibido,
)
from control_entes.modules.planes.dominio.modelos import MENSAJE_PLAN_NO_EXISTE
from control_entes.modules.planes.infraestructura.avances_documentos_bd import RepositorioAvancesDocumentosBd
from control_entes.shared.errores import DatosRechazados
from tests.ayudas import VerificadorSimulado, cabecera, subida, token_de
from tests.conftest import RAIZ_REPOSITORIO, config_de_prueba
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
from tests.integracion.storage_en_base_local import StorageEnBaseLocal

pytestmark = pytest.mark.anyio

API = "/api/v1/planes"
PDF = b"%PDF-1.4 ficticio de la prueba B-36 p3 " + secrets.token_bytes(16)
SIN_PERMISO_RUTA = "Tu rol no tiene permiso para esta operación"
PDF_NO_VALIDO_47 = "El PDF del soporte no es válido: vuelva a adjuntarlo desde la aplicación"  # 47:212
YA_REVISADO = "Este avance ya fue revisado"  # 40:297
NO_LO_VALIDA_QUIEN_LO_REPORTO = "Un avance no lo valida quien lo reportó"  # 40:299
DESCRIPCION_BASE = "Describe el avance (mínimo 10 caracteres)"  # 47:192


def _id(n: int) -> str:
    return f"00000000-0000-4000-8000-0000000{n:05x}"


PE, PF, PB = _id(0x3001), _id(0x3002), _id(0x3003)
HV, HE, HF, HB = _id(0x3101), _id(0x3102), _id(0x3103), _id(0x3104)
AV1, AV2, AV3, AV4, AV5 = _id(0x3201), _id(0x3202), _id(0x3203), _id(0x3204), _id(0x3205)
AE, AR, AQ, AF, AB = _id(0x3206), _id(0x3207), _id(0x3208), _id(0x3209), _id(0x320A)
VR, VQ = _id(0x3301), _id(0x3302)
INEXISTENTE = _id(0xFFFFF)


@dataclass(frozen=True, slots=True)
class BaseAvances:
    nombre: str
    url_admin: str
    url_app: str
    cuentas: dict[str, Cuenta]


async def _sembrar(con: asyncpg.Connection[asyncpg.Record], cuentas: dict[str, Cuenta]) -> None:
    dep_a, dep_b = cuentas["secA"].dependencia_id, cuentas["secB"].dependencia_id
    await con.execute("select set_config('pm.interno', '1', false)")
    await con.execute(
        "insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values"
        " ($1::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p3 · PE', '2026-02-01', 'en_ejecucion'),"
        " ($2::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p3 · PF', '2026-02-01', 'formulacion'),"
        " ($3::uuid, 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA B-36 p3 · PB', '2026-02-01', 'en_ejecucion')",
        PE,
        PF,
        PB,
    )
    await con.execute(
        "insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, formulacion_estado, orden)"
        " values ($1::uuid, $5::uuid, '1', 'PRUEBA · validado', $8, 'validado', 1),"
        " ($2::uuid, $5::uuid, '2', 'PRUEBA · enviado', $8, 'enviado', 2),"
        " ($3::uuid, $6::uuid, '1', 'PRUEBA · en formulación', $8, 'validado', 1),"
        " ($4::uuid, $7::uuid, '1', 'PRUEBA · de la dependencia B', $9, 'validado', 1)",
        HV,
        HE,
        HF,
        HB,
        PE,
        PF,
        PB,
        dep_a,
        dep_b,
    )
    acciones = [
        (AV1, PE, HV, dep_a),
        (AV2, PE, HV, dep_a),
        (AV3, PE, HV, dep_a),
        (AV4, PE, HV, dep_a),
        (AV5, PE, HV, dep_a),
        (AE, PE, HE, dep_a),
        (AR, PE, HV, dep_a),
        (AQ, PE, HV, dep_a),
        (AF, PF, HF, dep_a),
        (AB, PB, HB, dep_b),
    ]
    for orden, (accion, plan, hallazgo, dep) in enumerate(acciones, start=1):
        await con.execute(
            "insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, cantidad, fecha_inicio,"
            " fecha_fin, orden) values ($1::uuid, $2::uuid, $3::uuid, $4, 'PRUEBA · acción', 100, '2026-02-01',"
            " '2026-12-31', $5)",
            accion,
            plan,
            hallazgo,
            dep,
            orden,
        )
    await con.execute(
        "insert into public.pm_avances (id, accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,"
        " radicado_orfeo, reportado_por) values"
        " ($1::uuid, $3::uuid, $5::uuid, $6, '2026-06-30', 10, 'PRUEBA · de CI', '20261100099999', $7::uuid),"
        " ($2::uuid, $4::uuid, $5::uuid, $6, '2026-06-30', 40, 'PRUEBA · reportado por A', '20261100099998', $8::uuid)",
        VR,
        VQ,
        AR,
        AQ,
        PE,
        dep_a,
        cuentas["ci"].id,
        cuentas["secA"].id,
    )
    await con.execute("select set_config('pm.interno', '', false)")


async def _crear_base(base: BaseDePrueba) -> BaseAvances:
    clave = urlsplit(base.url_app).password
    assert clave
    nombre = "ce_planes_av_" + secrets.token_hex(6)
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
    return BaseAvances(nombre, url_admin, url_para(base.url_admin_servidor, nombre, "ce_app", clave), cuentas)


@pytest.fixture(scope="module")
def base_avances(base: BaseDePrueba) -> Iterator[BaseAvances]:
    creada = ejecutar(_crear_base(base))
    try:
        yield creada
    finally:
        ejecutar(_borrar_base(base.url_admin_servidor, creada.nombre))


@pytest.fixture(scope="module")
def storage(base_avances: BaseAvances) -> StorageEnBaseLocal:
    """Un solo Storage simulado para todo el módulo (los bytes viven en memoria)."""
    return StorageEnBaseLocal(base_avances.url_admin)


@dataclass(frozen=True, slots=True)
class Entorno:
    cliente: httpx2.AsyncClient
    base: BaseAvances
    storage: StorageEnBaseLocal
    pool: asyncpg.Pool[asyncpg.Record]

    def h(self, clave: str) -> dict[str, str]:
        return cabecera(token_de(self.base.cuentas[clave].id, "aal2"))

    async def consulta(self, sql: str, *argumentos: object) -> Any:
        con = await asyncpg.connect(self.base.url_admin)
        try:
            return await con.fetch(sql, *argumentos)
        finally:
            await con.close()

    async def avances_de(self, accion: str) -> list[dict[str, Any]]:
        filas = await self.consulta(
            "select to_jsonb(v)::text as j from public.pm_avances v where v.accion_id = $1::uuid order by created_at",
            accion,
        )
        return [dict(json.loads(f["j"])) for f in filas]

    async def objetos(self, deposito: str) -> dict[str, str]:
        filas = await self.consulta(
            "select name, owner::text as owner from storage.objects where bucket_id = $1", deposito
        )
        return {str(f["name"]): str(f["owner"]) for f in filas}

    async def repositorio_como(self, clave: str) -> RepositorioAvancesDocumentosBd:
        sesion = await VerificadorSimulado().verificar(token_de(self.base.cuentas[clave].id, "aal2"))
        return RepositorioAvancesDocumentosBd(TransaccionesDeUsuario(self.pool, sesion))


@pytest.fixture
async def e(
    base_avances: BaseAvances, storage: StorageEnBaseLocal, sql_revisado_como_en_produccion: None
) -> AsyncIterator[Entorno]:
    pool = await crear_pool(base_avances.url_app, min_size=1, max_size=2)
    try:
        app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), pool=pool, almacen=storage)
        transporte = httpx2.ASGITransport(app=app)
        async with httpx2.AsyncClient(transport=transporte, base_url="http://backend.prueba") as cliente:
            yield Entorno(cliente, base_avances, storage, pool)
    finally:
        await pool.close()


def _q(**cambios: str) -> dict[str, str]:
    datos = {"fecha_corte": "2026-11-30", "cantidad": "50", "descripcion": "PRUEBA · avance por la API"}
    datos.update(cambios)
    return datos


async def _reportar(
    e: Entorno, quien: str, accion: str, pdf: bytes | None = PDF, tipo: str = "application/pdf", **datos: str
) -> httpx2.Response:
    entrada = {**_q(**datos), "tipo_archivo": tipo if pdf is not None else ""}
    return await e.cliente.post(f"{API}/acciones/{accion}/avances", **subida(entrada, pdf or b"", e.h(quien)))


def _error(r: httpx2.Response, estado: int, texto: str | None = None) -> None:
    assert r.status_code == estado, r.text
    if texto is not None:
        assert r.json()["detail"] == texto, r.text


# --- sesión y cuenta --------------------------------------------------------------------------------------------------


async def test_sin_sesion_401_e_inactivo_403(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}/acciones/{AV1}/avances", **subida(_q(), PDF))
    assert r.status_code == 401
    _error(await _reportar(e, "inactivo", AV1), 403)
    assert (await e.cliente.get(f"{API}/archivos/inventario")).status_code == 401
    assert (await e.cliente.get(f"{API}/archivos/inventario", headers=e.h("inactivo"))).status_code == 403
    assert await e.avances_de(AV1) == []


# --- reportar ----------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("quien", ["admin", "ci", "alcalde"])
async def test_el_super_administrador_control_interno_y_el_alcalde_no_reportan_avances(e: Entorno, quien: str) -> None:
    antes = await e.objetos("soportes")
    _error(await _reportar(e, quien, AV1), 403)
    assert await e.avances_de(AV1) == []
    assert await e.objetos("soportes") == antes


async def test_la_dependencia_reporta_con_pdf_propio_en_la_ruta_del_47(e: Entorno) -> None:
    r = await _reportar(e, "secA", AV1)
    assert r.status_code == 201, r.text
    cuerpo = r.json()
    assert cuerpo["hash"] == hashlib.sha256(PDF).hexdigest()
    (avance,) = await e.avances_de(AV1)
    assert avance["id"] == cuerpo["id"]
    assert avance["estado"] == "reportado"
    assert avance["reportado_por"] == e.base.cuentas["secA"].id
    assert avance["soporte_hash"] == cuerpo["hash"]
    ruta = avance["soporte_path"]
    assert ruta.startswith(f"pm/{PE}/{AV1}_")
    assert ruta.endswith(".pdf")
    assert (await e.objetos("soportes"))[ruta] == e.base.cuentas["secA"].id  # dueño = quien reporta (47)
    assert e.storage.contiene("soportes", ruta)
    assert Decimal(str(avance["cantidad"])) == Decimal(50)


async def test_el_enlace_reporta_solo_con_radicado_orfeo(e: Entorno) -> None:
    r = await _reportar(e, "enlA", AV2, pdf=None, radicado_orfeo=" 2026 1100 0123 45 ")
    assert r.status_code == 201, r.text
    assert r.json()["hash"] is None
    (avance,) = await e.avances_de(AV2)
    assert avance["radicado_orfeo"] == "20261100012345"  # sin espacios, como la pantalla
    assert avance["soporte_path"] is None


async def test_otra_dependencia_no_ve_la_accion_y_no_sube_nada(e: Entorno) -> None:
    antes = await e.objetos("soportes")
    _error(await _reportar(e, "secB", AV3), 404, MENSAJE_ACCION_NO_EXISTE)
    assert await e.avances_de(AV3) == []
    assert await e.objetos("soportes") == antes


@pytest.mark.parametrize(
    ("accion", "mensaje"),
    [(AF, MENSAJE_PLAN_EN_FORMULACION), (AE, MENSAJE_HALLAZGO_SIN_VALIDAR), (AQ, MENSAJE_AVANCE_PENDIENTE)],
)
async def test_reglas_de_la_base_revisadas_antes_de_subir_el_pdf(e: Entorno, accion: str, mensaje: str) -> None:
    antes = await e.objetos("soportes")
    _error(await _reportar(e, "secA", accion), 422, mensaje)
    assert await e.objetos("soportes") == antes


@pytest.mark.parametrize(
    ("pdf", "tipo", "datos", "estado", "mensaje"),
    [
        (b"<html>no soy un PDF</html>", "application/pdf", {}, 422, MENSAJE_PDF_INVALIDO),
        (PDF, "image/png", {}, 422, "El soporte debe ser un archivo PDF"),
        (b"%PDF-" + b"0" * (10 * 1024 * 1024), "application/pdf", {}, 413, MENSAJE_PDF_GRANDE),
        (PDF, "application/pdf", {"fecha_corte": "2099-01-01"}, 422, "La fecha de corte no puede ser futura"),
        (PDF, "application/pdf", {"cantidad": "-1"}, 422, "El avance debe ser un número mayor o igual a cero"),
        (None, "", {}, 422, "Adjunta el PDF del soporte o indica el radicado ORFEO"),
    ],
)
async def test_reglas_de_la_pantalla(
    e: Entorno, pdf: bytes | None, tipo: str, datos: dict[str, str], estado: int, mensaje: str
) -> None:
    antes = await e.objetos("soportes")
    _error(await _reportar(e, "secA", AV3, pdf=pdf, tipo=tipo, **datos), estado, mensaje)
    assert await e.avances_de(AV3) == []
    assert await e.objetos("soportes") == antes


async def test_si_la_base_rechaza_despues_de_subir_el_pdf_queda_suelto_y_se_anota(e: Entorno) -> None:
    """Seis emojis son 12 unidades en JavaScript (la pantalla lo deja pasar) y 6 caracteres en PostgreSQL (la base lo
    rechaza, 47:192): el PDF ya subido NO se puede borrar porque «soportes» no tiene política de borrado (HALLAZGO de
    DISENO_BACKEND §18.2; el backend lo anota en el registro técnico)."""
    antes = set(await e.objetos("soportes"))
    _error(await _reportar(e, "secA", AV3, descripcion="😀😀😀😀😀😀"), 422, DESCRIPCION_BASE)
    assert await e.avances_de(AV3) == []
    nuevos = set(await e.objetos("soportes")) - antes
    assert len(nuevos) == 1
    assert next(iter(nuevos)).startswith(f"pm/{PE}/{AV3}_")


async def test_el_47_rechaza_pdf_ajeno_reusado_o_fuera_de_formato(e: Entorno) -> None:
    """La API nunca deja escoger la ruta (la arma el backend); aquí se llama al repositorio directo, como el usuario,
    para comprobar que la BASE (47) es la barrera."""
    (avance_a,) = await e.avances_de(AV1)
    ruta_usada = avance_a["soporte_path"]
    repo = await e.repositorio_como("enlA")
    huella = hashlib.sha256(PDF).hexdigest()
    datos = AvanceRecibido("2026-11-30", Decimal(10), "PRUEBA · intento con PDF ajeno", "")
    # (a) un PDF que subió OTRA cuenta (secA) con el formato correcto para AV4
    ajeno = f"pm/{PE}/{AV4}_1765000000001.pdf"
    usuario_sec = await _usuario_almacen(e, "secA")
    await e.storage.subir(usuario_sec, "soportes", ajeno, PDF, "application/pdf", reemplazar=False)
    # (c) uno propio pero fuera de formato
    propio_mal = f"pm/{PE}/otro_{AV4}_1765000000002.pdf"
    usuario_enl = await _usuario_almacen(e, "enlA")
    await e.storage.subir(usuario_enl, "soportes", propio_mal, PDF, "application/pdf", reemplazar=False)
    for ruta in (ajeno, ruta_usada, propio_mal, f"pm/{PE}/{AV4}_1765000000003.pdf"):
        with pytest.raises(DatosRechazados, match=PDF_NO_VALIDO_47):
            await repo.reportar(AV4, datos, date(2026, 11, 30), ruta, huella)
    assert await e.avances_de(AV4) == []


async def _usuario_almacen(e: Entorno, clave: str) -> Any:
    from control_entes.core.almacen import UsuarioAlmacen
    from control_entes.core.sesion import Rol

    token = token_de(e.base.cuentas[clave].id, "aal2")
    sesion = await VerificadorSimulado().verificar(token)
    return UsuarioAlmacen(sesion, Rol(e.base.cuentas[clave].rol), token)


# --- revisar -------------------------------------------------------------------------------------------------------


async def test_la_dependencia_no_revisa_avances(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}/avances/{VQ}/revision", json={"estado": "validado"}, headers=e.h("secA"))
    _error(r, 403)


async def test_nadie_valida_lo_que_el_mismo_reporto(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}/avances/{VR}/revision", json={"estado": "validado"}, headers=e.h("ci"))
    _error(r, 422, NO_LO_VALIDA_QUIEN_LO_REPORTO)
    (avance,) = await e.avances_de(AR)
    assert avance["estado"] == "reportado"


async def test_control_interno_devuelve_con_observacion_y_valida(e: Entorno) -> None:
    r = await e.cliente.post(
        f"{API}/avances/{VQ}/revision", json={"estado": "devuelto", "observacion": " ab "}, headers=e.h("ci")
    )
    _error(r, 422, MENSAJE_DEVOLUCION)
    (avance,) = await e.avances_de(AQ)
    assert avance["estado"] == "reportado"
    # Valida el que reportó el secretario de A en la prueba de arriba (AV1)
    (avance_a,) = await e.avances_de(AV1)
    r = await e.cliente.post(f"{API}/avances/{avance_a['id']}/revision", json={"estado": "validado"}, headers=e.h("ci"))
    assert r.status_code == 204, r.text
    (validado,) = await e.avances_de(AV1)
    assert validado["estado"] == "validado"
    assert validado["revisado_por"] == e.base.cuentas["ci"].id
    filas = await e.consulta("select avance from public.pm_acciones where id = $1::uuid", AV1)
    assert Decimal(filas[0]["avance"]) == Decimal(50)
    # Revisar de nuevo: el texto de la base
    r = await e.cliente.post(
        f"{API}/avances/{avance_a['id']}/revision", json={"estado": "validado"}, headers=e.h("admin")
    )
    _error(r, 422, YA_REVISADO)


async def test_revisar_un_avance_que_no_existe_es_404(e: Entorno) -> None:
    r = await e.cliente.post(f"{API}/avances/{INEXISTENTE}/revision", json={"estado": "validado"}, headers=e.h("ci"))
    _error(r, 404, MENSAJE_AVANCE_NO_EXISTE)


# --- documentos ----------------------------------------------------------------------------------------------------


async def _subir(e: Entorno, quien: str, plan: str | None, nombre: str = "Informe ficticio.pdf") -> httpx2.Response:
    datos = {"nombre": nombre, "tipo": "informe_final", "observaciones": "PRUEBA"}
    if plan is not None:
        datos["plan_id"] = plan
    return await e.cliente.post(f"{API}/documentos", **subida(datos, PDF, e.h(quien)))


async def _documento(e: Entorno, doc: str) -> dict[str, Any] | None:
    filas = await e.consulta(
        "select to_jsonb(d)::text as j from public.archivo_documentos d where d.id = $1::uuid", doc
    )
    return dict(json.loads(filas[0]["j"])) if filas else None


async def test_documentos_quien_sube_y_quien_ve(e: Entorno) -> None:
    _error(await _subir(e, "alcalde", PE), 403)
    r = await _subir(e, "secA", PE)
    assert r.status_code == 201, r.text
    doc_a = r.json()["id"]
    fila = await _documento(e, doc_a)
    assert fila is not None
    assert fila["subido_por"] == e.base.cuentas["secA"].id
    assert fila["subido_email"] == "seca.ficticio@ficticio.test"
    assert fila["sha256"] == hashlib.sha256(PDF).hexdigest()
    assert fila["mime"] == "application/pdf"
    assert fila["tamano"] == len(PDF)
    assert fila["path"].startswith(f"{PE}/")
    assert fila["path"].endswith("-Informe_ficticio.pdf")
    assert (await e.objetos("archivo"))[fila["path"]] == e.base.cuentas["secA"].id
    # La dependencia B no ve el plan PE: no sube nada ahí
    antes = await e.objetos("archivo")
    _error(await _subir(e, "secB", PE), 404, MENSAJE_PLAN_NO_EXISTE)
    # Sin plan, la política del depósito no deja a la dependencia (29:127-129)
    _error(await _subir(e, "secA", None), 403)
    assert await e.objetos("archivo") == antes
    # Contenido: quien lo subió, el alcalde y el admin sí; otra dependencia y otra cuenta de la misma, no
    for quien in ("secA", "alcalde", "admin", "ci"):
        r = await e.cliente.get(f"{API}/documentos/{doc_a}/contenido", headers=e.h(quien))
        assert r.status_code == 200, (quien, r.text)
        assert r.content == PDF
        assert r.headers["content-disposition"] == "attachment"
    for quien in ("secB", "enlA"):
        _error(await e.cliente.get(f"{API}/documentos/{doc_a}/contenido", headers=e.h(quien)), 404)
    # Descarga directa del depósito por la ruta (inventario): la dependencia B tampoco
    params = {"deposito": "archivo", "path": fila["path"]}
    _error(await e.cliente.post(f"{API}/archivos/contenido", json=params, headers=e.h("secB")), 404)
    assert (await e.cliente.post(f"{API}/archivos/contenido", json=params, headers=e.h("secA"))).content == PDF


async def test_archivo_no_permitido_y_contenido_que_no_coincide(e: Entorno) -> None:
    antes = await e.objetos("archivo")
    r = await e.cliente.post(f"{API}/documentos", **subida({"nombre": "virus.exe", "plan_id": PE}, PDF, e.h("ci")))
    _error(r, 422, "Tipo de archivo no permitido: use PDF, Excel, Word o CSV")
    r = await e.cliente.post(f"{API}/documentos", **subida({"nombre": "tabla.xlsx", "plan_id": PE}, PDF, e.h("ci")))
    _error(r, 422)
    assert "no corresponde a un XLSX" in r.json()["detail"]
    assert await e.objetos("archivo") == antes


async def test_papelera_y_purgar_solo_admin_y_solo_en_papelera(e: Entorno) -> None:
    r = await _subir(e, "ci", PE, "Oficio ficticio.pdf")
    assert r.status_code == 201, r.text
    doc = r.json()["id"]
    fila = await _documento(e, doc)
    assert fila is not None
    ruta = fila["path"]
    _error(await e.cliente.patch(f"{API}/documentos/{doc}", json={"papelera": True}, headers=e.h("secA")), 403)
    _error(await e.cliente.delete(f"{API}/documentos/{doc}", headers=e.h("ci")), 403)
    _error(await e.cliente.delete(f"{API}/documentos/{doc}", headers=e.h("admin")), 422, MENSAJE_SOLO_EN_PAPELERA)
    assert e.storage.contiene("archivo", ruta)
    r = await e.cliente.patch(f"{API}/documentos/{doc}", json={"papelera": True}, headers=e.h("ci"))
    assert r.status_code == 204, r.text
    fila = await _documento(e, doc)
    assert fila is not None
    assert fila["eliminado_at"] is not None
    assert fila["eliminado_por"] == e.base.cuentas["ci"].id  # lo pone archivo_doc_guard (20:215)
    r = await e.cliente.patch(f"{API}/documentos/{doc}", json={"papelera": False}, headers=e.h("ci"))
    assert r.status_code == 204
    fila = await _documento(e, doc)
    assert fila is not None
    assert fila["eliminado_at"] is None
    assert fila["eliminado_por"] is None
    await e.cliente.patch(f"{API}/documentos/{doc}", json={"papelera": True}, headers=e.h("admin"))
    r = await e.cliente.delete(f"{API}/documentos/{doc}", headers=e.h("admin"))
    assert r.status_code == 204, r.text
    assert await _documento(e, doc) is None
    assert ruta not in await e.objetos("archivo")
    assert not e.storage.contiene("archivo", ruta)
    _error(await e.cliente.delete(f"{API}/documentos/{doc}", headers=e.h("admin")), 404, MENSAJE_DOCUMENTO_NO_EXISTE)
    _error(await e.cliente.patch(f"{API}/documentos/{doc}", json={"papelera": True}, headers=e.h("ci")), 404)


async def test_purgar_avisa_si_el_deposito_falla_y_no_da_error_si_el_archivo_ya_no_estaba(
    e: Entorno, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Con 503 la 3.0 repite por Supabase directo y termina de borrar el archivo (datos/api/combinar.ts)."""

    async def _caido(*_a: object, **_k: object) -> bool:
        raise AlmacenNoDisponible("El depósito no responde.")

    async def _no_estaba(*_a: object, **_k: object) -> bool:
        return False

    for borrar, estado in ((_caido, 503), (_no_estaba, 204)):
        r = await _subir(e, "ci", PE, "Oficio ficticio.pdf")
        assert r.status_code == 201, r.text
        doc = r.json()["id"]
        await e.cliente.patch(f"{API}/documentos/{doc}", json={"papelera": True}, headers=e.h("admin"))
        monkeypatch.setattr(e.storage, "borrar", borrar)
        r = await e.cliente.delete(f"{API}/documentos/{doc}", headers=e.h("admin"))
        assert r.status_code == estado, r.text
        if estado == 503:
            assert r.json()["detail"] == MENSAJE_PURGA_INCOMPLETA
        assert await _documento(e, doc) is None
        monkeypatch.undo()


# --- inventario y descarga -----------------------------------------------------------------------------------------


async def test_inventario_recortado_por_la_base(e: Entorno) -> None:
    (avance_a,) = await e.avances_de(AV1)
    ruta_avance = avance_a["soporte_path"]
    r = await e.cliente.get(f"{API}/archivos/inventario", headers=e.h("admin"))
    assert r.status_code == 200, r.text
    admin = r.json()
    assert {
        "deposito": "soportes",
        "path": ruta_avance,
        "nombre": f"Avance {avance_a['id']}.pdf",
        "sha256": avance_a["soporte_hash"],
        "origen": "Soporte de avance",
    } in admin
    assert any(i["deposito"] == "archivo" for i in admin)
    r = await e.cliente.get(f"{API}/archivos/inventario", headers=e.h("secB"))
    otra = r.json()
    assert all(i["path"] != ruta_avance for i in otra)
    assert all(i["deposito"] != "archivo" for i in otra)
    # Descargar el soporte del avance de A: la dependencia A y el admin sí; la B no (46:81-91)
    params = {"deposito": "soportes", "path": ruta_avance}
    for quien, estado in (("secA", 200), ("admin", 200), ("alcalde", 200), ("secB", 404)):
        r = await e.cliente.post(f"{API}/archivos/contenido", json=params, headers=e.h(quien))
        assert r.status_code == estado, (quien, r.text)
        if estado == 200:
            assert r.content == PDF
        else:
            assert r.json()["detail"] == MENSAJE_ARCHIVO_NO_EXISTE
    # Script 53 (B-51): las tres entregadas quedan registradas; comprobar la huella («verificacion») no es descargar.
    cuantas = "select count(*) as n from public.descargas where ruta = $1"
    assert (await e.consulta(cuantas, ruta_avance))[0]["n"] == 3
    r = await e.cliente.post(f"{API}/archivos/contenido", json={**params, "uso": "verificacion"}, headers=e.h("admin"))
    assert (r.status_code, r.content) == (200, PDF)
    # Entregar sin registrar es solo para el Super administrador (Configuración): nadie más se salta el registro
    for quien in ("secA", "enlA", "ci", "alcalde"):
        r = await e.cliente.post(
            f"{API}/archivos/contenido", json={**params, "uso": "verificacion"}, headers=e.h(quien)
        )
        _error(r, 403)
    assert (await e.consulta(cuantas, ruta_avance))[0]["n"] == 3
    r = await e.cliente.post(
        f"{API}/archivos/contenido", json={"deposito": "soportes", "path": "../x.pdf"}, headers=e.h("admin")
    )
    _error(r, 422)


# --- validación (8-dic-2026): rutas manipuladas y saltos entre depósitos ------------------------------------------


async def test_validacion_rutas_manipuladas_no_sacan_archivos_ajenos(e: Entorno) -> None:
    """Validador de B-36 p3: la dependencia B no llega al soporte de A ni a un documento de A por ninguna forma de
    escribir la ruta (``..``, barras de más, ``%2F``, mayúsculas, otro depósito, bytes de control); la A sí llega a lo
    suyo con la ruta exacta."""
    (avance_a,) = await e.avances_de(AV1)
    ruta = str(avance_a["soporte_path"])
    url = f"{API}/archivos/contenido"
    for path in (
        "../" + ruta,
        "./" + ruta,
        ruta.replace("/", "//", 1),
        "/" + ruta,
        ruta + "/",
        ruta.replace("/", "/../", 1),
        ruta.replace("/", "\\"),
        ruta + "\x00",
        ruta + "?x=1",
        ruta + "#x",
        "%2E%2E/" + ruta,
        "pm/" + "a" * 1100,
    ):
        _error(await e.cliente.post(url, json={"deposito": "soportes", "path": path}, headers=e.h("secB")), 422)
    for deposito in ("respaldos", "plantillas", "Soportes", "SOPORTES", "soportes/..", ""):
        r = await e.cliente.post(url, json={"deposito": deposito, "path": ruta}, headers=e.h("secB"))
        _error(r, 422)
    # Con formato válido pero de otra cuenta, en mayúsculas o en el otro depósito: «no existe» (la política decide)
    for deposito, path in (("soportes", ruta), ("soportes", ruta.upper()), ("archivo", ruta)):
        r = await e.cliente.post(url, json={"deposito": deposito, "path": path}, headers=e.h("secB"))
        _error(r, 404, MENSAJE_ARCHIVO_NO_EXISTE)
    # La barra codificada (%2F) en el JSON es texto tal cual: no es una ruta válida para nadie
    codificada = {"deposito": "soportes", "path": ruta.replace("/", "%2F")}
    _error(await e.cliente.post(url, json=codificada, headers=e.h("secA")), 422)
    r = await e.cliente.post(url, json={"deposito": "soportes", "path": ruta}, headers=e.h("secA"))
    assert r.status_code == 200, r.text
    assert r.content == PDF
    assert r.headers["content-disposition"] == "attachment"
    assert r.headers["x-content-type-options"] == "nosniff"
    # Un documento de A: ni por id ni por su ruta en «archivo» ni en «soportes» para B; un id mal escrito es 422
    sub = await _subir(e, "secA", PE, "Validacion ficticia.pdf")
    assert sub.status_code == 201, sub.text
    doc = sub.json()["id"]
    fila = await _documento(e, doc)
    assert fila is not None
    for deposito in ("archivo", "soportes"):
        r = await e.cliente.post(url, json={"deposito": deposito, "path": fila["path"]}, headers=e.h("secB"))
        _error(r, 404, MENSAJE_ARCHIVO_NO_EXISTE)
    _error(await e.cliente.get(f"{API}/documentos/{doc}/contenido", headers=e.h("secB")), 404)
    _error(await e.cliente.get(f"{API}/documentos/no-es-un-uuid/contenido", headers=e.h("secB")), 422)
    # «..%2F..» se decodifica antes de elegir la ruta: no coincide con ninguna y responde el 404 del enrutador
    _error(
        await e.cliente.get(f"{API}/documentos/..%2F..%2Fx/contenido", headers=e.h("secB")),
        404,
        "La dirección solicitada no existe.",
    )  # AD-41: en español
    # La dependencia no mueve ni purga, ni el admin purga fuera de la papelera: el archivo sigue con su fila
    _error(await e.cliente.delete(f"{API}/documentos/{doc}", headers=e.h("secA")), 403)
    _error(await e.cliente.delete(f"{API}/documentos/{doc}", headers=e.h("admin")), 422, MENSAJE_SOLO_EN_PAPELERA)
    assert e.storage.contiene("archivo", fila["path"])
    assert await _documento(e, doc) is not None


# --- AD-39: la consulta del manual de operación encuentra los archivos que ningún registro usa ------------------------


async def test_ad39_la_consulta_del_manual_encuentra_solo_los_archivos_sueltos(e: Entorno) -> None:
    """Corre el SQL TAL COMO está en el manual (INSTALACION_SERVIDOR.md §8.1), en una transacción que se deshace."""
    manual = (RAIZ_REPOSITORIO / "docs" / "backend" / "INSTALACION_SERVIDOR.md").read_text(encoding="utf-8")
    sql = manual.split("### 8.1 ", 1)[1].split("```sql\n", 1)[1].split("```", 1)[0]
    assert not re.search(r"\b(insert|update|delete|drop|alter|truncate)\b", re.sub(r"'[^']*'", "''", sql), re.I)
    assert (await _subir(e, "ci", PE, "AD-39 ficticio.pdf")).status_code == 201
    con = await asyncpg.connect(e.base.url_admin)
    transaccion = con.transaction()
    await transaccion.start()
    try:
        await con.execute("update storage.objects set created_at = now() - interval '2 days'")
        antes = {(f["deposito"], f["ruta"]) for f in await con.fetch(sql)}
        usados = await con.fetch(
            "select 'soportes' as deposito, soporte_path as ruta, id from public.pm_avances"
            " where soporte_path is not null"
            " union all select 'archivo', path, id from public.archivo_documentos"
        )
        assert {f["deposito"] for f in usados} == {"soportes", "archivo"}
        assert not antes & {(f["deposito"], f["ruta"]) for f in usados}
        sueltos = [("soportes", "2026/AD39-suelto_1.pdf"), ("archivo", "general/2026/ad39-suelto.pdf")]
        await con.executemany(
            "insert into storage.objects (bucket_id, name, created_at) values ($1, $2, now() - interval '2 days')",
            sueltos,
        )
        await con.execute(
            "insert into storage.objects (bucket_id, name, created_at) values"
            " ('soportes', '2026/AD39-recien-subido_1.pdf', now()),"
            " ('plantillas', 'ad39.docx', now() - interval '2 days')"
        )
        filas = {(f["deposito"], f["ruta"]): f["en_papelera"] for f in await con.fetch(sql)}
        assert {k: v for k, v in filas.items() if k not in antes} == dict.fromkeys(sueltos, False)
        # Un avance borrado se puede restaurar desde la papelera: su PDF sale marcado para NO borrarlo
        avance = next(f for f in usados if f["deposito"] == "soportes")
        await con.execute("delete from public.pm_avances where id = $1", avance["id"])
        filas = {(f["deposito"], f["ruta"]): f["en_papelera"] for f in await con.fetch(sql)}
        assert filas[("soportes", avance["ruta"])] is True
    finally:
        await transaccion.rollback()
        await con.close()


# --- script 51: la dependencia carga el plan firmado (PF está «en firmas»: en formulación con HF validado) -----------


async def _cargar_firmado(
    e: Entorno, quien: str, plan: str, ordenador: str = "Ordenador Ficticio de A", pdf: bytes = PDF
) -> httpx2.Response:
    datos = {"ordenador_gasto": ordenador, "tipo_archivo": "application/pdf"}
    return await e.cliente.post(f"{API}/{plan}/plan-firmado", **subida(datos, pdf, e.h(quien)))


@pytest.mark.parametrize("quien", ["ci", "alcalde"])
async def test_51_control_interno_y_el_despacho_no_cargan_el_plan_firmado(e: Entorno, quien: str) -> None:
    antes = await e.objetos("archivo")
    _error(await _cargar_firmado(e, quien, PF), 403)
    assert await e.objetos("archivo") == antes


async def test_51_otra_dependencia_no_ve_el_plan_y_no_sube_nada(e: Entorno) -> None:
    antes = await e.objetos("archivo")
    _error(await _cargar_firmado(e, "secB", PF), 404, "El plan no existe")
    assert await e.objetos("archivo") == antes


async def test_51_reglas_de_la_base_plan_suscrito_y_ordenador_del_gasto(e: Entorno) -> None:
    antes = await e.objetos("archivo")
    _error(
        await _cargar_firmado(e, "secA", PE),
        422,
        "El plan ya no está en formulación: el plan firmado se carga antes de registrar la suscripción",
    )
    _error(
        await _cargar_firmado(e, "secA", PF, ordenador=" Ana "),
        422,
        "Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)",
    )
    _error(await _cargar_firmado(e, "secA", PF, pdf=b"PK no es pdf"), 422, "El archivo no parece ser un PDF válido")
    (plan,) = await e.consulta("select plan_firmado_doc_id from public.pm_planes where id = $1::uuid", PF)
    assert plan["plan_firmado_doc_id"] is None
    assert await e.objetos("archivo") == antes  # ningún rechazo deja el PDF suelto en el depósito


async def test_51_la_dependencia_carga_el_plan_firmado_con_su_cuenta_como_duena(e: Entorno) -> None:
    r = await _cargar_firmado(e, "secA", PF, ordenador="  Ordenador Ficticio de A  ")
    assert r.status_code == 201, r.text
    doc = r.json()["id"]
    (fila,) = await e.consulta(
        "select p.plan_firmado_doc_id::text as doc, p.ordenador_gasto, d.path, d.tipo, d.sha256, d.subido_por::text"
        " as subido_por from public.pm_planes p join public.archivo_documentos d on d.id = p.plan_firmado_doc_id"
        " where p.id = $1::uuid",
        PF,
    )
    assert (fila["doc"], fila["ordenador_gasto"], fila["tipo"]) == (doc, "Ordenador Ficticio de A", "soporte")
    assert fila["sha256"] == hashlib.sha256(PDF).hexdigest()
    assert fila["path"].startswith(f"{PF}/plan_firmado_")
    assert fila["path"].endswith(".pdf")
    assert fila["subido_por"] == e.base.cuentas["secA"].id
    assert (await e.objetos("archivo"))[fila["path"]] == e.base.cuentas["secA"].id  # dueño = quien carga (51)
    # /planes/datos anuncia el 51 a la 3.0
    r = await e.cliente.get(f"{API}/datos", headers=e.h("ci"))
    assert r.status_code == 200, r.text
    assert r.json()["v51"] is True
    assert {p["id"]: p["plan_firmado_doc_id"] for p in r.json()["planes"]}[PF] == doc
