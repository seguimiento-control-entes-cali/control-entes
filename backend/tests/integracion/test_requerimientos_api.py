"""B-35 de punta a punta contra PostgreSQL de PRUEBA: requerimientos por la API, con la lista blanca de SQL ENCENDIDA.

Contrato: ``RepositorioRequerimientos`` (``frontend/src/datos/contratos/index.ts:236-262``). Permisos de la base:
``req_read``/``req_ins``/``req_upd`` (``01_schema.sql:354-363``), ``cerrar_requerimiento`` (39:181-219),
``escalar_requerimiento`` (44:134-150) y la lectura de «soportes» del 46 (46:81-91). Los archivos pasan por
``storage_en_base_local.StorageEnBaseLocal``: las políticas RLS reales de ``storage.objects`` con los bytes en memoria
(Storage de verdad: por verificar en ``control-entes-prueba``, B-43).

Variante con el script 47 (``cerrar_requerimiento`` exige que el PDF sea de quien cierra, sin uso y con el formato
``<vigencia>/…_<hora>.pdf``; PR #114, aún sin unir): en una base APARTE con el 47 instalado. Toma el archivo de
``supabase/47_soporte_path_propio.sql`` si ya está en el repositorio o de la variable ``CE_SCRIPT_47``; si no hay
ninguno, se OMITE y lo dice.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import asyncpg
import httpx2
import pytest

from control_entes.core.bd import crear_pool
from control_entes.main import crear_app
from control_entes.modules.requerimientos.dominio.modelos import (
    DEPOSITO_SOPORTES,
    MENSAJE_RADICADO_REPETIDO,
    MENSAJE_SIN_PERMISO,
    TIPO_PDF,
)
from tests.ayudas import VerificadorSimulado, cabecera, subida, token_de
from tests.conftest import RAIZ_REPOSITORIO, config_de_prueba
from tests.contrato.test_contratos_catalogos_directorio import campos_de_interfaz
from tests.integracion.preparar_bd import (
    INSTALADOR,
    SUPABASE_SIMULADO,
    BaseDePrueba,
    Cuenta,
    _borrar_base,
    _datos_ficticios,
    ejecutar,
    url_para,
    verificar_cadena_como_admin,
)
from tests.integracion.storage_en_base_local import StorageEnBaseLocal

pytestmark = pytest.mark.anyio

API = "/api/v1/requerimientos"
PDF = b"%PDF-1.4 ficticio de la prueba B-35 " + secrets.token_bytes(16)
FECHA_ENVIO = "2026-11-10"  # entre la radicación (2026-10-01) y hoy
CAMPOS_3_0 = set(
    campos_de_interfaz(
        (RAIZ_REPOSITORIO / "frontend" / "src" / "dominio" / "requerimientos.ts").read_text(encoding="utf-8"),
        "Requerimiento",
    )
)


@dataclass(frozen=True, slots=True)
class Entorno:
    cliente: httpx2.AsyncClient
    storage: StorageEnBaseLocal
    cuentas: dict[str, Cuenta]
    url_admin: str
    ente: int

    def h(self, clave: str) -> dict[str, str]:
        return cabecera(token_de(self.cuentas[clave].id, "aal2"))

    def dep(self, clave: str) -> int:
        dep = self.cuentas[clave].dependencia_id
        assert dep is not None
        return dep


async def _entorno(url_admin: str, url_app: str, cuentas: dict[str, Cuenta]) -> AsyncIterator[Entorno]:
    pool = await crear_pool(url_app, min_size=1, max_size=1)
    storage = StorageEnBaseLocal(url_admin)
    con = await asyncpg.connect(url_admin)
    try:
        ente = int(await con.fetchval("select min(id) from public.entes"))
    finally:
        await con.close()
    try:
        app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), pool=pool, almacen=storage)
        transporte = httpx2.ASGITransport(app=app)
        async with httpx2.AsyncClient(transport=transporte, base_url="http://backend.prueba") as cliente:
            yield Entorno(cliente, storage, cuentas, url_admin, ente)
    finally:
        await pool.close()


@pytest.fixture
async def e(base: BaseDePrueba, sql_revisado_como_en_produccion: None) -> AsyncIterator[Entorno]:
    async for entorno in _entorno(base.url_admin, base.url_app, base.cuentas):
        yield entorno


def _radicado() -> str:
    return f"2026EE{secrets.randbelow(10**9):09d}"


def _orfeo() -> str:
    return f"2026{secrets.randbelow(10**10):010d}"


async def _crear(e: Entorno, quien: str, dependencia: int, radicado: str | None = None) -> httpx2.Response:
    return await e.cliente.post(
        API,
        headers=e.h(quien),
        json={
            "radicado": radicado or _radicado(),
            "vigencia": 2026,
            "ente_id": e.ente,
            "dependencia_id": dependencia,
            "asunto": "PRUEBA · requerimiento B-35",
            "fecha_radicacion": "2026-10-01",
            "fecha_limite": "2026-10-22",
        },
    )


async def _nuevo(e: Entorno, dependencia: int) -> str:
    r = await _crear(e, "admin", dependencia)
    assert r.status_code == 201, r.text
    return str(r.json()["id"])


async def _cerrar(e: Entorno, quien: str, req: str, orfeo: str, pdf: bytes = PDF) -> httpx2.Response:
    return await e.cliente.post(
        f"{API}/{req}/cierre",
        **subida({"orfeo": orfeo, "fecha": FECHA_ENVIO, "tipo_archivo": TIPO_PDF}, pdf, e.h(quien)),
    )


async def _fila(e: Entorno, sql: str, *args: object) -> asyncpg.Record:
    con = await asyncpg.connect(e.url_admin)
    try:
        fila = await con.fetchrow(sql, *args)
    finally:
        await con.close()
    assert fila is not None
    return fila


# --- Lista ------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("quien", "ve_a", "ve_b"),
    [
        ("admin", True, True),
        ("alcalde", True, True),
        ("ci", True, True),
        ("secA", True, False),
        ("enlA", True, False),
        ("secB", False, True),
    ],
)
async def test_lista_por_rol_y_dependencia_con_los_campos_de_la_3_0(
    e: Entorno, quien: str, ve_a: bool, ve_b: bool
) -> None:
    r = await e.cliente.get(API, params={"vigencia": 2026}, headers=e.h(quien))
    assert r.status_code == 200, r.text
    filas: list[dict[str, Any]] = r.json()
    radicados = {f["radicado"] for f in filas}
    assert ("2026EE00000101" in radicados) is ve_a
    assert ("2026EE00000102" in radicados) is ve_b
    assert all(set(f) == CAMPOS_3_0 for f in filas)
    deps = {f["dependencia_id"] for f in filas}
    if quien in ("secA", "enlA"):
        assert deps == {e.dep("secA")}
    assert [(f["fecha_limite"], f["id"]) for f in filas] == sorted((f["fecha_limite"], f["id"]) for f in filas)


async def test_lista_de_otra_vigencia_y_cuenta_inactiva(e: Entorno) -> None:
    r = await e.cliente.get(API, params={"vigencia": 1999}, headers=e.h("admin"))
    assert (r.status_code, r.json()) == (200, [])
    r = await e.cliente.get(API, params={"vigencia": 2026}, headers=e.h("inactivo"))
    assert r.status_code == 403


# --- Crear ------------------------------------------------------------------------------------------------------


async def test_crear_admin_y_enlace_en_su_dependencia_con_auditoria(e: Entorno) -> None:
    r = await _crear(e, "enlA", e.dep("enlA"), radicado=" 2026ee77" + f"{secrets.randbelow(10**6):06d} ")
    assert r.status_code == 201, r.text
    nuevo = r.json()["id"]
    fila = await _fila(
        e, "select radicado, estado, dependencia_id from public.requerimientos where id = $1::uuid", nuevo
    )
    assert re.fullmatch(r"2026EE77[0-9]{6}", fila["radicado"])  # limpio y en mayúsculas, como la pantalla
    assert (fila["estado"], fila["dependencia_id"]) == ("abierto", e.dep("enlA"))
    evento = await _fila(
        e,
        "select usuario::text, accion from public.audit_log where tabla = 'requerimientos' and registro_id = $1"
        " order by id desc limit 1",
        nuevo,
    )
    assert (evento["usuario"], evento["accion"]) == (e.cuentas["enlA"].id, "INSERT")


async def test_crear_enlace_en_otra_dependencia_es_403_y_repetido_es_409(e: Entorno) -> None:
    r = await _crear(e, "enlA", e.dep("secB"))
    assert (r.status_code, r.json()["detail"]) == (403, MENSAJE_SIN_PERMISO)
    radicado = _radicado()
    assert (await _crear(e, "admin", e.dep("secB"), radicado)).status_code == 201
    r = await _crear(e, "admin", e.dep("secB"), radicado)
    assert (r.status_code, r.json()["detail"]) == (409, MENSAJE_RADICADO_REPETIDO)


@pytest.mark.parametrize("quien", ["alcalde", "ci", "secA", "secB"])
async def test_crear_otros_roles_403_sin_tocar_la_base(e: Entorno, quien: str) -> None:
    assert (await _crear(e, quien, e.dep("secA"))).status_code == 403


# --- Cierre con PDF ---------------------------------------------------------------------------------------------


async def test_cierre_de_punta_a_punta_con_auditoria_y_soporte_del_que_cierra(e: Entorno) -> None:
    req = await _nuevo(e, e.dep("enlA"))
    orfeo = _orfeo()
    r = await _cerrar(e, "enlA", req, orfeo)
    assert r.status_code == 200, r.text
    assert r.json() == {"hash": hashlib.sha256(PDF).hexdigest()}
    fila = await _fila(
        e,
        "select estado, orfeo_salida, fecha_cierre::text, soporte_path, soporte_hash from public.requerimientos"
        " where id = $1::uuid",
        req,
    )
    assert (fila["estado"], fila["orfeo_salida"], fila["fecha_cierre"]) == ("cerrado", orfeo, FECHA_ENVIO)
    assert fila["soporte_hash"] == hashlib.sha256(PDF).hexdigest()
    ruta = str(fila["soporte_path"])
    assert re.fullmatch(r"2026/[A-Za-z0-9._-]*_[0-9]+[.]pdf", ruta)  # formato del script 47
    objeto = await _fila(e, "select owner::text from storage.objects where bucket_id = 'soportes' and name = $1", ruta)
    assert objeto["owner"] == e.cuentas["enlA"].id
    assert e.storage.contiene(DEPOSITO_SOPORTES, ruta)
    evento = await _fila(
        e,
        "select usuario::text, accion from public.audit_log where tabla = 'requerimientos' and registro_id = $1"
        " order by id desc limit 1",
        req,
    )
    assert (evento["usuario"], evento["accion"]) == (e.cuentas["enlA"].id, "UPDATE")
    con = await asyncpg.connect(e.url_admin)
    try:
        cadena = await verificar_cadena_como_admin(con, e.cuentas["admin"].id)
    finally:
        await con.close()
    assert cadena["ok"] is True, cadena

    # Enlace del PDF según la lectura del 46: lo ven admin, quien lo subió y quien ve el requerimiento; otra
    # dependencia no (404, como si no existiera).
    for quien, codigo in (("enlA", 200), ("secA", 200), ("admin", 200), ("alcalde", 200), ("ci", 200), ("secB", 404)):
        r = await e.cliente.post(f"{API}/soportes/enlace", json={"path": ruta}, headers=e.h(quien))
        assert r.status_code == codigo, (quien, r.text)
    # Script 53 (B-51): cada enlace entregado queda registrado a nombre de quien lo pidió, y auditado; el negado, no.
    registro = await _fila(
        e,
        "select array_agg(d.usuario::text order by d.id) as usuarios, count(a.id) as auditadas from public.descargas d"
        " left join public.audit_log a on a.tabla = 'descargas' and a.registro_id = d.id::text"
        " where d.deposito = 'soportes' and d.ruta = $1",
        ruta,
    )
    esperadas = [e.cuentas[q].id for q in ("enlA", "secA", "admin", "alcalde", "ci")]
    assert (registro["usuarios"], registro["auditadas"]) == (esperadas, 5)

    # Cerrarlo otra vez: 422 sin subir otro PDF.
    r = await _cerrar(e, "enlA", req, _orfeo())
    assert (r.status_code, r.json()["detail"]) == (422, "El requerimiento ya está cerrado")


async def test_cierre_de_un_requerimiento_que_no_ve_es_404_sin_subir(e: Entorno) -> None:
    req = await _nuevo(e, e.dep("secB"))
    antes = await _fila(e, "select count(*) as n from storage.objects where bucket_id = 'soportes'")
    r = await _cerrar(e, "enlA", req, _orfeo())
    assert r.status_code == 404
    despues = await _fila(e, "select count(*) as n from storage.objects where bucket_id = 'soportes'")
    assert despues["n"] == antes["n"]


async def test_cierre_rechazado_por_la_base_deja_el_pdf_y_lo_anota(
    e: Entorno, caplog: pytest.LogCaptureFixture
) -> None:
    """secB no ve el requerimiento de A que ya usa el ORFEO: la revisión previa no lo detecta, el PDF se sube y la base
    rechaza el cierre (índice único del ORFEO, 01:109 → «ya fue registrado», 39:212-214). «soportes» no tiene
    política de borrado: el PDF queda y se anota ``soporte_sin_borrar`` (hallazgo de B-35)."""
    orfeo = _orfeo()
    req_a = await _nuevo(e, e.dep("enlA"))
    assert (await _cerrar(e, "enlA", req_a, orfeo)).status_code == 200
    req_b = await _nuevo(e, e.dep("secB"))
    r = await _cerrar(e, "secB", req_b, orfeo, pdf=PDF + b" B")
    assert r.status_code == 422
    assert r.json()["detail"] == f"El radicado ORFEO {orfeo} ya fue registrado en otro requerimiento"
    fila = await _fila(e, "select estado, soporte_path from public.requerimientos where id = $1::uuid", req_b)
    assert (fila["estado"], fila["soporte_path"]) == ("abierto", None)
    huerfano = await _fila(
        e,
        "select name, owner::text from storage.objects where bucket_id = 'soportes' and owner = $1::uuid"
        " order by name desc limit 1",
        e.cuentas["secB"].id,
    )
    assert e.storage.contiene(DEPOSITO_SOPORTES, str(huerfano["name"]))
    assert "soporte_sin_borrar" in caplog.text


@pytest.mark.parametrize("quien", ["alcalde", "ci"])
async def test_cierre_roles_sin_permiso_403(e: Entorno, quien: str) -> None:
    req = await _nuevo(e, e.dep("secA"))
    assert (await _cerrar(e, quien, req, _orfeo())).status_code == 403


# --- Corregir (script 62, falla 9) -------------------------------------------------------------------------------

MOTIVO = "El asunto quedó mal escrito al registrarlo"


def _correccion(e: Entorno, dependencia: int, radicado: str, **cambios: object) -> dict[str, object]:
    return {
        "radicado": radicado,
        "ente_id": e.ente,
        "dependencia_id": dependencia,
        "asunto": "PRUEBA · requerimiento B-35 (corregido)",
        "fecha_radicacion": "2026-10-01",
        "fecha_limite": "2026-10-22",
        "motivo": MOTIVO,
    } | cambios


async def test_corregir_con_motivo_cambia_los_datos_y_la_auditoria_guarda_antes_despues_y_porque(e: Entorno) -> None:
    radicado = _radicado()
    r = await _crear(e, "admin", e.dep("secA"), radicado)
    assert r.status_code == 201, r.text
    req = str(r.json()["id"])
    cuerpo = _correccion(e, e.dep("secB"), radicado)
    r = await e.cliente.post(f"{API}/{req}/correccion", headers=e.h("admin"), json=cuerpo)
    assert r.status_code == 204, r.text
    fila = await _fila(
        e,
        "select asunto, dependencia_id, estado, correccion_motivo, corregido_por::text from public.requerimientos"
        " where id = $1::uuid",
        req,
    )
    assert (fila["asunto"], fila["dependencia_id"], fila["estado"]) == (cuerpo["asunto"], e.dep("secB"), "abierto")
    assert (fila["correccion_motivo"], fila["corregido_por"]) == (MOTIVO, e.cuentas["admin"].id)
    evento = await _fila(
        e,
        "select usuario::text, accion, cambios from public.audit_log where tabla = 'requerimientos'"
        " and registro_id = $1 order by id desc limit 1",
        req,
    )
    cambios = json.loads(evento["cambios"]) if isinstance(evento["cambios"], str) else evento["cambios"]
    assert (evento["usuario"], evento["accion"]) == (e.cuentas["admin"].id, "UPDATE")
    assert cambios["asunto"] == {"de": "PRUEBA · requerimiento B-35", "a": cuerpo["asunto"]}
    assert cambios["dependencia_id"] == {"de": e.dep("secA"), "a": e.dep("secB")}
    assert cambios["correccion_motivo"]["a"] == MOTIVO


async def test_corregir_con_el_radicado_de_otro_lo_rechaza_la_base_sin_cambiar_nada(e: Entorno) -> None:
    otro = _radicado()
    assert (await _crear(e, "admin", e.dep("secA"), otro)).status_code == 201
    radicado = _radicado()
    r = await _crear(e, "admin", e.dep("secA"), radicado)
    req = str(r.json()["id"])
    r = await e.cliente.post(f"{API}/{req}/correccion", headers=e.h("admin"), json=_correccion(e, e.dep("secA"), otro))
    assert r.status_code == 422, r.text
    assert r.json()["detail"] == f"Ya hay otro requerimiento registrado con el radicado {otro}."
    fila = await _fila(e, "select radicado, correccion_motivo from public.requerimientos where id = $1::uuid", req)
    assert (fila["radicado"], fila["correccion_motivo"]) == (radicado, None)


@pytest.mark.parametrize("quien", ["alcalde", "ci", "secA", "enlA"])
async def test_corregir_otros_roles_403_sin_tocar_la_base(e: Entorno, quien: str) -> None:
    radicado = _radicado()
    req = str((await _crear(e, "admin", e.dep("secA"), radicado)).json()["id"])
    r = await e.cliente.post(
        f"{API}/{req}/correccion", headers=e.h(quien), json=_correccion(e, e.dep("secA"), radicado)
    )
    assert r.status_code == 403, r.text
    fila = await _fila(e, "select asunto from public.requerimientos where id = $1::uuid", req)
    assert fila["asunto"] == "PRUEBA · requerimiento B-35"


async def test_una_escritura_directa_de_los_datos_la_rechaza_la_guarda_del_62(e: Entorno) -> None:
    """Aunque la política req_upd deja escribir al admin, la guarda del 62 exige pasar por «Corregir» (con motivo)."""
    req = await _nuevo(e, e.dep("secA"))
    con = await asyncpg.connect(e.url_admin)
    try:
        async with con.transaction():
            await con.execute(
                "select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)",
                e.cuentas["admin"].id,
                json.dumps({"sub": e.cuentas["admin"].id, "aal": "aal2"}),
            )
            with pytest.raises(asyncpg.RaiseError, match="Corregir"):
                await con.execute("update public.requerimientos set asunto = 'otro' where id = $1::uuid", req)
    finally:
        await con.close()


# --- Reabrir (script 63) -----------------------------------------------------------------------------------------

MOTIVO_REAPERTURA = "Se cerró con el ORFEO de otro requerimiento"


async def test_reabrir_con_motivo_deja_abierto_conserva_la_auditoria_y_se_cierra_otra_vez(e: Entorno) -> None:
    req = await _nuevo(e, e.dep("secA"))
    orfeo = _orfeo()
    assert (await _cerrar(e, "enlA", req, orfeo)).status_code == 200
    antes = await _fila(e, "select soporte_path, soporte_hash from public.requerimientos where id = $1::uuid", req)
    r = await e.cliente.post(
        f"{API}/{req}/reapertura", headers=e.h("admin"), json={"motivo": f"  {MOTIVO_REAPERTURA} "}
    )
    assert r.status_code == 204, r.text
    fila = await _fila(
        e,
        "select estado, orfeo_salida, fecha_cierre, soporte_path, soporte_hash, reapertura_motivo, reabierto_por::text"
        " from public.requerimientos where id = $1::uuid",
        req,
    )
    assert tuple(fila.values()) == ("abierto", None, None, None, None, MOTIVO_REAPERTURA, e.cuentas["admin"].id)
    evento = await _fila(
        e,
        "select usuario::text, cambios from public.audit_log where tabla = 'requerimientos'"
        " and registro_id = $1 order by id desc limit 1",
        req,
    )
    cambios = json.loads(evento["cambios"]) if isinstance(evento["cambios"], str) else evento["cambios"]
    assert evento["usuario"] == e.cuentas["admin"].id
    assert cambios["estado"] == {"de": "cerrado", "a": "abierto"}
    assert cambios["orfeo_salida"] == {"de": orfeo, "a": None}
    assert cambios["soporte_path"] == {"de": antes["soporte_path"], "a": None}
    assert cambios["soporte_hash"] == {"de": antes["soporte_hash"], "a": None}
    assert cambios["reapertura_motivo"]["a"] == MOTIVO_REAPERTURA
    # Otra vez: ya no está cerrado (422); y se cierra de nuevo con un PDF nuevo y el mismo ORFEO, que quedó libre
    r = await e.cliente.post(f"{API}/{req}/reapertura", headers=e.h("admin"), json={"motivo": MOTIVO_REAPERTURA})
    assert r.status_code == 422, r.text
    assert r.json()["detail"] == "Este requerimiento no está cerrado: no hay nada que reabrir."
    assert (await _cerrar(e, "enlA", req, orfeo)).status_code == 200


async def test_reabrir_sin_motivo_422_sin_tocar_la_base(e: Entorno) -> None:
    req = await _nuevo(e, e.dep("secA"))
    assert (await _cerrar(e, "enlA", req, _orfeo())).status_code == 200
    r = await e.cliente.post(f"{API}/{req}/reapertura", headers=e.h("admin"), json={"motivo": "  corto  "})
    assert r.status_code == 422, r.text
    assert r.json()["detail"] == "Escriba el motivo de la reapertura (mínimo 10 caracteres)."
    fila = await _fila(e, "select estado from public.requerimientos where id = $1::uuid", req)
    assert fila["estado"] == "cerrado"


@pytest.mark.parametrize("quien", ["alcalde", "ci", "secA", "enlA"])
async def test_reabrir_otros_roles_403_sin_tocar_la_base(e: Entorno, quien: str) -> None:
    req = await _nuevo(e, e.dep("secA"))
    assert (await _cerrar(e, "enlA", req, _orfeo())).status_code == 200
    r = await e.cliente.post(f"{API}/{req}/reapertura", headers=e.h(quien), json={"motivo": MOTIVO_REAPERTURA})
    assert r.status_code == 403, r.text
    fila = await _fila(e, "select estado from public.requerimientos where id = $1::uuid", req)
    assert fila["estado"] == "cerrado"


# --- Escalar ----------------------------------------------------------------------------------------------------


async def test_escalar_registra_la_alerta_y_la_marca(e: Entorno) -> None:
    req = await _nuevo(e, e.dep("enlA"))
    for quien, canal in (("enlA", "correo"), ("ci", "registro"), ("alcalde", "whatsapp"), ("admin", "disciplinario")):
        r = await e.cliente.post(f"{API}/{req}/escalamientos", headers=e.h(quien), json={"canal": canal})
        assert r.status_code == 204, (quien, r.text)
    filas = await _fila(
        e,
        "select count(*) as n, array_agg(canal order by id) as canales,"
        " array_agg(enviado_por::text order by id) as quien"
        " from public.alertas_log where requerimiento_id = $1::uuid",
        req,
    )
    assert filas["n"] == 4
    assert filas["canales"] == ["correo", "registro", "whatsapp", "disciplinario"]
    assert filas["quien"][0] == e.cuentas["enlA"].id
    marca = await _fila(e, "select escalado_at from public.requerimientos where id = $1::uuid", req)
    assert marca["escalado_at"] is not None


async def test_escalar_de_otra_dependencia_o_canal_desconocido(e: Entorno) -> None:
    req_b = await _nuevo(e, e.dep("secB"))
    r = await e.cliente.post(f"{API}/{req_b}/escalamientos", headers=e.h("enlA"), json={"canal": "correo"})
    assert (r.status_code, r.json()["detail"]) == (422, "El requerimiento no existe o ya está cerrado")
    r = await e.cliente.post(f"{API}/{req_b}/escalamientos", headers=e.h("admin"), json={"canal": "paloma"})
    assert r.status_code == 422
    r = await e.cliente.post(f"{API}/{req_b}/escalamientos", headers=e.h("secB"), json={"canal": "correo"})
    assert r.status_code == 403


# --- Variante con el script 47 -----------------------------------------------------------------------------------


def _script_47() -> Path | None:
    en_repo = RAIZ_REPOSITORIO / "supabase" / "47_soporte_path_propio.sql"
    if en_repo.exists():
        return en_repo
    externo = os.environ.get("CE_SCRIPT_47", "").strip()
    return Path(externo) if externo else None


@dataclass(frozen=True, slots=True)
class Base47:
    nombre: str
    url_admin: str
    url_app: str
    cuentas: dict[str, Cuenta]


async def _crear_base_47(base: BaseDePrueba, texto_47: str) -> Base47:
    clave = urlsplit(base.url_app).password
    assert clave
    nombre = "ce_req47_" + secrets.token_hex(6)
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
        await con.execute(texto_47)
        instalado = await con.fetchval(
            "select position('o.owner = auth.uid()' in prosrc) > 0 from pg_proc where proname = 'cerrar_requerimiento'"
        )
        assert instalado, "el 47 no quedó instalado"
    finally:
        await con.close()
    return Base47(nombre, url_admin, url_para(base.url_admin_servidor, nombre, "ce_app", clave), cuentas)


@pytest.fixture(scope="module")
def base_47(base: BaseDePrueba) -> Iterator[Base47]:
    script = _script_47()
    if script is None:
        pytest.skip("El script 47 aún no está en el repositorio: defina CE_SCRIPT_47 con su ruta para esta variante.")
    creada = ejecutar(_crear_base_47(base, script.read_text(encoding="utf-8")))
    try:
        yield creada
    finally:
        ejecutar(_borrar_base(base.url_admin_servidor, creada.nombre))


@pytest.fixture
async def e47(base_47: Base47, sql_revisado_como_en_produccion: None) -> AsyncIterator[Entorno]:
    async for entorno in _entorno(base_47.url_admin, base_47.url_app, base_47.cuentas):
        yield entorno


async def test_con_el_47_el_cierre_por_la_api_sigue_funcionando(e47: Entorno) -> None:
    """El backend sube con el token de quien cierra (owner = su cuenta) y en el formato de ``rutaSoporte``: el 47 lo
    acepta. Un segundo cierre con el MISMO PDF ya registrado no es posible por la API (cada cierre genera su ruta)."""
    req = await _nuevo(e47, e47.dep("enlA"))
    r = await _cerrar(e47, "enlA", req, _orfeo())
    assert r.status_code == 200, r.text
    fila = await _fila(e47, "select estado, soporte_path from public.requerimientos where id = $1::uuid", req)
    assert fila["estado"] == "cerrado"
    objeto = await _fila(
        e47, "select owner::text from storage.objects where bucket_id = 'soportes' and name = $1", fila["soporte_path"]
    )
    assert objeto["owner"] == e47.cuentas["enlA"].id
    # secA cierra uno de su dependencia: también pasa (el PDF es suyo).
    req2 = await _nuevo(e47, e47.dep("secA"))
    assert (await _cerrar(e47, "secA", req2, _orfeo())).status_code == 200


async def test_con_el_47_un_pdf_ajeno_se_rechaza_en_la_base(e47: Entorno) -> None:
    """Lo que el 47 cierra: si el PDF en la ruta no es de quien cierra (aquí, lo subió el admin), la base lo rechaza
    aunque el backend ya lo hubiera subido. Se llama a la función como enlA, igual que lo haría la ruta."""
    req = await _nuevo(e47, e47.dep("enlA"))
    ruta = f"2026/AJENO_{secrets.randbelow(10**12)}.pdf"
    con = await asyncpg.connect(e47.url_admin)
    try:
        await con.execute(
            "insert into storage.objects (bucket_id, name, owner) values ('soportes', $1, $2::uuid)",
            ruta,
            e47.cuentas["admin"].id,
        )
        async with con.transaction():
            await con.execute(
                "select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)",
                e47.cuentas["enlA"].id,
                '{"aal":"aal2"}',
            )
            await con.execute("set local role authenticated")
            with pytest.raises(asyncpg.RaiseError, match="El PDF del soporte no es válido"):
                async with con.transaction():
                    await con.execute(
                        "select public.cerrar_requerimiento($1::uuid, $2, $3::date, $4, $5)",
                        req,
                        _orfeo(),
                        date.fromisoformat(FECHA_ENVIO),
                        ruta,
                        hashlib.sha256(PDF).hexdigest(),
                    )
    finally:
        await con.close()
