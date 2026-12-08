"""B-30 de punta a punta contra PostgreSQL de PRUEBA: catálogos por la API, con la lista blanca de SQL ENCENDIDA.

Contrato: ``RepositorioCatalogos`` (``frontend/src/datos/contratos/index.ts:129-146``). Permisos:
``01_schema.sql:338-345``
y el depósito «plantillas» (``30_proyectar_respuesta.sql:19-36``, simulado en memoria: ``core/almacen.py``). Auditoría:
cada escritura deja su fila en ``audit_log`` firmada con el usuario real (``01_schema.sql:197``) y la cadena sigue
íntegra. La base es la de la sesión de pruebas (``preparar_bd``); los nombres que se crean aquí son propios de este
archivo para no chocar con otras pruebas.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import asyncpg
import httpx2
import pytest

from control_entes.core.sesion import Aal, Sesion
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.catalogos.dominio.modelos import DatosEnte
from control_entes.modules.catalogos.infraestructura.repositorio_bd import RepositorioCatalogosBd
from control_entes.shared.enmascarado import ocultar_celular
from tests.ayudas import cabecera, token_de
from tests.integracion.preparar_bd import BaseDePrueba, verificar_cadena_como_admin

pytestmark = pytest.mark.anyio

API = "/api/v1/catalogos"
TIPO_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
DOCX = b"PK\x03\x04" + b"[Content_Types].xml" + b"\x00" * 64 + b"word/document.xml" + b"\x01\x02"
LECTORES = ["admin", "alcalde", "ci", "secA", "enlA", "secB"]
NO_ADMIN = ["alcalde", "ci", "secA", "enlA", "secB"]


def _h(base: BaseDePrueba, clave: str, aal: Aal = "aal2") -> dict[str, str]:
    return cabecera(token_de(base.cuentas[clave].id, aal))


def _unico(prefijo: str) -> str:
    return f"{prefijo} {secrets.token_hex(4)}"


async def _ultimo_evento(con: asyncpg.Connection[asyncpg.Record]) -> asyncpg.Record:
    fila = await con.fetchrow(
        "select id, tabla, accion, registro_id, usuario, cambios::text as cambios from public.audit_log"
        " order by id desc limit 1"
    )
    assert fila is not None
    return fila


async def _max_auditoria(con: asyncpg.Connection[asyncpg.Record]) -> int:
    return int(await con.fetchval("select coalesce(max(id), 0) from public.audit_log"))


# --- Lecturas ------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("clave", LECTORES)
async def test_cada_rol_lee_los_catalogos_tal_como_estan_en_la_base(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], clave: str
) -> None:
    h = _h(base, clave)
    entes = await conexion_admin.fetch(
        "select id, nombre, sigla, tipo, activo, titular_nombre, titular_cargo from public.entes order by nombre"
    )
    r = await cliente_api.get(f"{API}/entes", headers=h)
    assert r.status_code == 200, r.text
    assert r.json() == [
        {
            "id": e["id"],
            "nombre": e["nombre"],
            "sigla": e["sigla"],
            "tipo": e["tipo"],
            "activo": e["activo"],
            "titularNombre": e["titular_nombre"],
            "titularCargo": e["titular_cargo"],
        }
        for e in entes
    ]
    deps = await conexion_admin.fetch(
        "select id, nombre, secretario_nombre, correo, telefono, activo, cargo_remitente from public.dependencias"
        " order by nombre"
    )
    r = await cliente_api.get(f"{API}/dependencias", headers=h)
    assert r.status_code == 200, r.text
    assert r.json() == [
        {
            "id": d["id"],
            "nombre": d["nombre"],
            "secretarioNombre": d["secretario_nombre"],
            "correo": d["correo"],
            # B-38 (decisión C0): secretario y enlace reciben solo los últimos 4 dígitos.
            "telefono": d["telefono"]
            if base.cuentas[clave].rol in ("admin", "alcalde", "control_interno")
            else ocultar_celular(d["telefono"]),
            "activo": d["activo"],
            "cargoRemitente": d["cargo_remitente"],
        }
        for d in deps
    ]
    config = await conexion_admin.fetchrow("select dias_rojo, correo_disciplinario from public.config where id = 1")
    assert config is not None
    r = await cliente_api.get(f"{API}/configuracion", headers=h)
    assert r.status_code == 200, r.text
    assert r.json() == {"diasRojo": config["dias_rojo"], "correoDisciplinario": config["correo_disciplinario"]}


@pytest.mark.parametrize(("clave", "aal"), [("inactivo", "aal2"), ("admin", "aal1"), ("alcalde", "aal1")])
@pytest.mark.parametrize("ruta", ["entes", "dependencias", "configuracion", "plantillas"])
async def test_sin_rol_efectivo_no_lee_nada(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, clave: str, aal: Aal, ruta: str
) -> None:
    assert (await cliente_api.get(f"{API}/{ruta}", headers=_h(base, clave, aal))).status_code == 403


async def test_la_configuracion_solo_entrega_lo_del_contrato(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba
) -> None:
    """``config`` tiene más columnas (resumen, avisos, respaldo: scripts 14, 17 y 24); por aquí solo salen dos."""
    r = await cliente_api.get(f"{API}/configuracion", headers=_h(base, "secA"))
    assert set(r.json()) == {"diasRojo", "correoDisciplinario"}


# --- Escrituras de entes y dependencias ---------------------------------------------------------------------


async def test_admin_crea_y_actualiza_un_ente_y_cada_paso_queda_en_la_auditoria(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    admin = base.cuentas["admin"].id
    nombre = _unico("Ente ficticio B-30")
    r = await cliente_api.post(
        f"{API}/entes",
        headers=_h(base, "admin"),
        json={"nombre": nombre, "sigla": "EF", "tipo": "Fiscal", "activo": True},
    )
    assert r.status_code == 201, r.text
    nuevo = r.json()["id"]
    fila = await conexion_admin.fetchrow("select * from public.entes where id = $1", nuevo)
    assert fila is not None
    assert (fila["nombre"], fila["sigla"], fila["tipo"], fila["activo"]) == (nombre, "EF", "Fiscal", True)
    assert (fila["titular_nombre"], fila["titular_cargo"]) == ("", "")  # `?? ''` de la 3.0
    evento = await _ultimo_evento(conexion_admin)
    assert (evento["tabla"], evento["accion"], evento["registro_id"], evento["usuario"]) == (
        "entes",
        "INSERT",
        str(nuevo),
        admin,
    )

    cambio = {
        "nombre": nombre,
        "sigla": "EF2",
        "tipo": "Fiscal",
        "activo": False,
        "titularNombre": "Titular Ficticio",
        "titularCargo": "Contralor ficticio",
    }
    r = await cliente_api.put(f"{API}/entes/{nuevo}", headers=_h(base, "admin"), json=cambio)
    assert r.status_code == 204, r.text
    fila = await conexion_admin.fetchrow("select * from public.entes where id = $1", nuevo)
    assert fila is not None
    assert (fila["sigla"], fila["activo"], fila["titular_nombre"], fila["titular_cargo"]) == (
        "EF2",
        False,
        "Titular Ficticio",
        "Contralor ficticio",
    )
    evento = await _ultimo_evento(conexion_admin)
    assert (evento["tabla"], evento["accion"], evento["usuario"]) == ("entes", "UPDATE", admin)
    assert '"sigla"' in evento["cambios"]
    assert (await verificar_cadena_como_admin(conexion_admin, admin))["ok"] is True


async def test_admin_crea_y_actualiza_una_dependencia_y_cada_paso_queda_en_la_auditoria(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    admin = base.cuentas["admin"].id
    datos: dict[str, Any] = {
        "nombre": _unico("Dependencia ficticia B-30"),
        "secretarioNombre": "Persona Ficticia",
        "correo": "persona.ficticia@cali.gov.co",
        "telefono": "",
        "activo": True,
        "cargoRemitente": "Secretario(a) ficticio(a)",
    }
    r = await cliente_api.post(f"{API}/dependencias", headers=_h(base, "admin"), json=datos)
    assert r.status_code == 201, r.text
    nuevo = r.json()["id"]
    fila = await conexion_admin.fetchrow("select * from public.dependencias where id = $1", nuevo)
    assert fila is not None
    assert (fila["secretario_nombre"], fila["correo"], fila["cargo_remitente"]) == (
        "Persona Ficticia",
        "persona.ficticia@cali.gov.co",
        "Secretario(a) ficticio(a)",
    )
    evento = await _ultimo_evento(conexion_admin)
    assert (evento["tabla"], evento["accion"], evento["registro_id"], evento["usuario"]) == (
        "dependencias",
        "INSERT",
        str(nuevo),
        admin,
    )
    sin_cargo = {k: v for k, v in datos.items() if k != "cargoRemitente"}
    r = await cliente_api.put(f"{API}/dependencias/{nuevo}", headers=_h(base, "admin"), json=sin_cargo)
    assert r.status_code == 204, r.text
    assert await conexion_admin.fetchval("select cargo_remitente from public.dependencias where id = $1", nuevo) == ""
    evento = await _ultimo_evento(conexion_admin)
    assert (evento["tabla"], evento["accion"], evento["usuario"]) == ("dependencias", "UPDATE", admin)
    assert (await verificar_cadena_como_admin(conexion_admin, admin))["ok"] is True


@pytest.mark.parametrize(
    ("ruta", "cuerpo", "mensaje"),
    [
        (
            "entes",
            {"sigla": "", "tipo": "Otro", "activo": True},
            "Ya existe un ente de control con ese nombre.",
        ),
        (
            "dependencias",
            {"secretarioNombre": "", "correo": "", "telefono": "", "activo": True},
            "Ya existe una dependencia con ese nombre.",
        ),
    ],
)
async def test_un_nombre_repetido_responde_409_con_mensaje_claro_y_sin_auditoria(
    cliente_api: httpx2.AsyncClient,
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    ruta: str,
    cuerpo: dict[str, Any],
    mensaje: str,
) -> None:
    """Comprueba también que los nombres de restricción del dominio existen en la base (``entes_nombre_key``...)."""
    nombre = _unico(f"Repetido B-30 {ruta}")
    assert (
        await cliente_api.post(f"{API}/{ruta}", headers=_h(base, "admin"), json={"nombre": nombre, **cuerpo})
    ).status_code == 201
    antes = await _max_auditoria(conexion_admin)
    r = await cliente_api.post(f"{API}/{ruta}", headers=_h(base, "admin"), json={"nombre": nombre, **cuerpo})
    assert (r.status_code, r.json()["codigo"], r.json()["detail"]) == (409, "conflicto", mensaje)
    assert await _max_auditoria(conexion_admin) == antes  # la transacción se deshizo: ni fila ni evento


@pytest.mark.parametrize("ruta", ["entes", "dependencias"])
async def test_actualizar_un_id_que_no_existe_responde_404(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, ruta: str
) -> None:
    cuerpo = (
        {"nombre": "x", "sigla": "", "tipo": "Otro", "activo": True}
        if ruta == "entes"
        else {"nombre": "x", "secretarioNombre": "", "correo": "", "telefono": "", "activo": True}
    )
    r = await cliente_api.put(f"{API}/{ruta}/987654321", headers=_h(base, "admin"), json=cuerpo)
    assert (r.status_code, r.json()["codigo"]) == (404, "no_encontrado")


@pytest.mark.parametrize("clave", NO_ADMIN)
async def test_solo_el_admin_escribe_los_catalogos(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], clave: str
) -> None:
    antes = await _max_auditoria(conexion_admin)
    ente = int(await conexion_admin.fetchval("select min(id) from public.entes"))
    dep = int(await conexion_admin.fetchval("select min(id) from public.dependencias"))
    cuerpo_ente = {"nombre": _unico("Intruso"), "sigla": "", "tipo": "Otro", "activo": True}
    cuerpo_dep = {"nombre": _unico("Intrusa"), "secretarioNombre": "", "correo": "", "telefono": "", "activo": True}
    h = _h(base, clave)
    respuestas = [
        await cliente_api.post(f"{API}/entes", headers=h, json=cuerpo_ente),
        await cliente_api.put(f"{API}/entes/{ente}", headers=h, json=cuerpo_ente),
        await cliente_api.post(f"{API}/dependencias", headers=h, json=cuerpo_dep),
        await cliente_api.put(f"{API}/dependencias/{dep}", headers=h, json=cuerpo_dep),
        await cliente_api.put(
            f"{API}/dependencias/{dep}/plantilla", headers={**h, "Content-Type": TIPO_DOCX}, content=DOCX
        ),
    ]
    assert [(x.status_code, x.json()["codigo"]) for x in respuestas] == [(403, "sin_permiso")] * 5
    assert await _max_auditoria(conexion_admin) == antes


@pytest.mark.parametrize("extra", [{"id": 5}, {"dependencia_id": 1}, {"created_at": "2026-01-01"}])
async def test_campos_que_no_son_del_contrato_se_rechazan(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, extra: dict[str, Any]
) -> None:
    cuerpo = {"nombre": _unico("Extra"), "sigla": "", "tipo": "Otro", "activo": True, **extra}
    r = await cliente_api.post(f"{API}/entes", headers=_h(base, "admin"), json=cuerpo)
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos")


@pytest.mark.parametrize(
    ("ruta", "cuerpo"),
    [
        ("entes", {"nombre": "x" * 501, "sigla": "", "tipo": "Otro", "activo": True}),
        ("entes", {"nombre": "Largo", "sigla": "", "tipo": "Otro", "activo": True, "titularCargo": "x" * 501}),
        (
            "dependencias",
            {"nombre": "Largo", "secretarioNombre": "x" * 501, "correo": "", "telefono": "", "activo": True},
        ),
    ],
)
async def test_un_texto_de_mas_de_500_caracteres_se_rechaza_sin_tocar_la_base(
    cliente_api: httpx2.AsyncClient,
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    ruta: str,
    cuerpo: dict[str, Any],
) -> None:
    """Validador (7-dic-2026): el tope ``LARGO_MAXIMO`` solo lo vigilaba ``openapi.json`` (mutación V1 de §16.4)."""
    antes = await _max_auditoria(conexion_admin)
    r = await cliente_api.post(f"{API}/{ruta}", headers=_h(base, "admin"), json=cuerpo)
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos")
    assert await _max_auditoria(conexion_admin) == antes


async def test_la_base_niega_aunque_el_filtro_del_backend_fallara(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Defensa en profundidad (DISENO §1): el repositorio, llamado SIN pasar por la ruta como alcalde (rol válido,
    no admin), choca con ``entes_ins`` (permiso negado) y ``entes_upd`` (no ve la fila: 0 actualizadas)."""

    sesion = Sesion(sub=base.cuentas["alcalde"].id, aal="aal2", vence=datetime.now(UTC) + timedelta(minutes=5))
    repo = RepositorioCatalogosBd(TransaccionesDeUsuario(pool, sesion))
    datos = DatosEnte(nombre=_unico("Sin filtro"), sigla="", tipo="Otro", activo=True)
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await repo.crear_ente(datos)
    ente = int(await conexion_admin.fetchval("select min(id) from public.entes"))
    assert await repo.actualizar_ente(ente, datos) is False
    assert await conexion_admin.fetchval("select count(*) from public.entes where nombre = $1", datos.nombre) == 0


# --- Plantillas (depósito «plantillas» simulado) ----------------------------------------------------------------


async def test_admin_sube_la_plantilla_y_cualquier_rol_la_descarga_y_la_ve_en_la_lista(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba
) -> None:
    dep = base.cuentas["secA"].dependencia_id
    assert dep is not None
    assert (await cliente_api.get(f"{API}/dependencias/{dep}/plantilla", headers=_h(base, "secA"))).status_code == 204
    assert (await cliente_api.get(f"{API}/plantillas", headers=_h(base, "secA"))).json() == []
    r = await cliente_api.put(
        f"{API}/dependencias/{dep}/plantilla", headers={**_h(base, "admin"), "Content-Type": TIPO_DOCX}, content=DOCX
    )
    assert r.status_code == 204, r.text
    for clave in LECTORES:
        r = await cliente_api.get(f"{API}/dependencias/{dep}/plantilla", headers=_h(base, clave))
        assert r.status_code == 200, (clave, r.text)
        assert r.content == DOCX
        assert r.headers["content-type"] == TIPO_DOCX
        assert (await cliente_api.get(f"{API}/plantillas", headers=_h(base, clave))).json() == [dep]
    otra = DOCX + b"version-2"
    r = await cliente_api.put(  # reemplazar (upsert de la 3.0)
        f"{API}/dependencias/{dep}/plantilla", headers={**_h(base, "admin"), "Content-Type": TIPO_DOCX}, content=otra
    )
    assert r.status_code == 204
    assert (await cliente_api.get(f"{API}/dependencias/{dep}/plantilla", headers=_h(base, "enlA"))).content == otra


@pytest.mark.parametrize(
    ("tipo", "contenido", "estado", "mensaje"),
    [
        ("application/pdf", DOCX, 422, "Elija un documento de Word (.docx) con el membrete de la dependencia."),
        (TIPO_DOCX, b"no es un zip", 422, "Elija un documento de Word (.docx) con el membrete de la dependencia."),
        (
            TIPO_DOCX,
            b"PK\x03\x04 sin el documento",
            422,
            "Elija un documento de Word (.docx) con el membrete de la dependencia.",
        ),
        (TIPO_DOCX, DOCX + b"\x00" * (5 * 1024 * 1024), 413, "La plantilla supera 5 MB."),
    ],
)
async def test_la_plantilla_se_revisa_antes_de_guardarla(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, tipo: str, contenido: bytes, estado: int, mensaje: str
) -> None:
    r = await cliente_api.put(
        f"{API}/dependencias/1/plantilla", headers={**_h(base, "admin"), "Content-Type": tipo}, content=contenido
    )
    assert (r.status_code, r.json()["detail"]) == (estado, mensaje)
    assert (await cliente_api.get(f"{API}/plantillas", headers=_h(base, "admin"))).json() == []
