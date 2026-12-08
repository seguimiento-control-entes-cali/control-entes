"""B-31 de punta a punta contra PostgreSQL de PRUEBA: directorio por la API, con la lista blanca de SQL ENCENDIDA.

Contrato: ``RepositorioDirectorio`` (``frontend/src/datos/contratos/index.ts:148-155``). Permisos: ``hist_read``
(``03_historico.sql:44-48``) y ``dir_read``/``dir_ins``/``dir_upd`` (``04_directorio_notificaciones.sql:36-40``).
Validación de la base: ``directorio_validar`` (``07_correo_institucional.sql:18-46``); ``dependencia_id`` lo rellena
``trg_dir_ids`` (``32_ids_dependencia_ente.sql:135-137``); auditoría: ``trg_audit_dir`` (``04:53-54``).

En la base de la sesión (``preparar_bd``) el histórico tiene una fila por dependencia A y B, con el mismo nombre que
``dependencias.nombre``. Cada prueba usa cargos propios para no chocar con otras.
"""

from __future__ import annotations

import secrets
from typing import Any

import asyncpg
import httpx2
import pytest

from control_entes.core.sesion import Aal
from tests.ayudas import cabecera, token_de
from tests.integracion.preparar_bd import BaseDePrueba, verificar_cadena_como_admin

pytestmark = pytest.mark.anyio

API = "/api/v1/directorio"


def _h(base: BaseDePrueba, clave: str, aal: Aal = "aal2") -> dict[str, str]:
    return cabecera(token_de(base.cuentas[clave].id, aal))


def _cargo() -> str:
    return f"Cargo ficticio {secrets.token_hex(4)}"


async def _nombre_dep(con: asyncpg.Connection[asyncpg.Record], dep_id: int | None) -> str:
    assert dep_id is not None
    return str(await con.fetchval("select nombre from public.dependencias where id = $1", dep_id))


def _responsable(organismo: str, cargo: str, **cambios: str) -> dict[str, Any]:
    return {"organismo": organismo, "cargo": cargo, "nombre": "", "telefono": "", "correo": "", **cambios}


async def _celular_libre(con: asyncpg.Connection[asyncpg.Record]) -> str:
    """Un celular ficticio que no esté en el directorio (índice único ``ux_directorio_telefono``, ``06:62``)."""
    while True:
        numero = "300" + "".join(secrets.choice("0123456789") for _ in range(7))
        if not await con.fetchval("select exists (select 1 from public.directorio where telefono = $1)", "57" + numero):
            return numero


# --- Organismos -----------------------------------------------------------------------------------------------


async def test_organismos_una_vez_cada_uno_con_el_tipo_de_su_primera_fila_y_recortados_por_dependencia(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Paridad con la 3.0 (``index.ts:1109-1123``): recorre el histórico por id y se queda con la primera aparición."""
    organismo = f"Organismo ficticio B-31 {secrets.token_hex(3)}"
    await conexion_admin.execute(
        "insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad, tipo_organismo) values"
        " (2026, $1, 'Ente ficticio', 'A tiempo', 'Secretaría'), (2026, $1, 'Ente ficticio', 'A tiempo', 'Otro')",
        organismo,
    )
    filas = await conexion_admin.fetch(
        "select organismo, tipo_organismo from public.historico_requerimientos order by id"
    )
    esperado: dict[str, str] = {}
    for f in filas:
        esperado.setdefault(f["organismo"], f["tipo_organismo"] or "")
    r = await cliente_api.get(f"{API}/organismos", headers=_h(base, "admin"))
    assert r.status_code == 200, r.text
    assert r.json() == [{"nombre": n, "nivel": v} for n, v in esperado.items()]
    assert {"nombre": organismo, "nivel": "Secretaría"} in r.json()

    nombre_a = await _nombre_dep(conexion_admin, base.cuentas["secA"].dependencia_id)
    for clave in ("secA", "enlA"):
        r = await cliente_api.get(f"{API}/organismos", headers=_h(base, clave))
        assert r.json() == [{"nombre": nombre_a, "nivel": esperado[nombre_a]}], clave
    nombre_b = await _nombre_dep(conexion_admin, base.cuentas["secB"].dependencia_id)
    assert [o["nombre"] for o in (await cliente_api.get(f"{API}/organismos", headers=_h(base, "secB"))).json()] == [
        nombre_b
    ]


# --- Responsables: lectura, escritura y auditoría --------------------------------------------------------------


async def test_admin_crea_alcalde_actualiza_la_base_normaliza_y_todo_queda_en_la_auditoria(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    dep_a = base.cuentas["secA"].dependencia_id
    nombre_a = await _nombre_dep(conexion_admin, dep_a)
    cargo = _cargo()
    celular = await _celular_libre(conexion_admin)
    r = await cliente_api.put(
        f"{API}/responsables",
        headers=_h(base, "admin"),
        json=_responsable(
            "  " + nombre_a.lower() + "  ",  # otra forma de escribirlo: la base guarda el nombre oficial
            "  " + cargo + " ",
            nombre="Persona   Ficticia Uno",
            telefono=celular[:3] + " " + celular[3:],
            correo=" Persona.Ficticia@CALI.gov.co ",
        ),
    )
    assert r.status_code == 204, r.text
    fila = await conexion_admin.fetchrow(
        "select id, organismo, cargo, nombre, telefono, correo, dependencia_id, updated_by::text as por"
        " from public.directorio where cargo = $1",
        cargo,
    )
    assert fila is not None
    assert (fila["organismo"], fila["cargo"], fila["nombre"], fila["telefono"], fila["correo"]) == (
        nombre_a,
        cargo,
        "Persona Ficticia Uno",
        "57" + celular,
        "persona.ficticia@cali.gov.co",
    )
    assert fila["dependencia_id"] == dep_a  # trg_dir_ids (script 32)
    assert fila["por"] == base.cuentas["admin"].id  # default auth.uid() (04:13): actuó el usuario real
    evento = await conexion_admin.fetchrow(
        "select tabla, accion, registro_id, usuario from public.audit_log order by id desc limit 1"
    )
    assert evento is not None
    assert tuple(evento) == ("directorio", "INSERT", str(fila["id"]), base.cuentas["admin"].id)

    # El alcalde actualiza el mismo responsable (misma dependencia y cargo): una sola fila, ahora con otro nombre.
    r = await cliente_api.put(
        f"{API}/responsables",
        headers=_h(base, "alcalde"),
        json=_responsable(nombre_a, cargo, nombre="Persona Ficticia Dos", telefono="57" + celular),
    )
    assert r.status_code == 204, r.text
    filas = await conexion_admin.fetch("select id, nombre, correo from public.directorio where cargo = $1", cargo)
    assert [(f["id"], f["nombre"], f["correo"]) for f in filas] == [(fila["id"], "Persona Ficticia Dos", "")]
    evento = await conexion_admin.fetchrow(
        "select tabla, accion, registro_id, usuario from public.audit_log order by id desc limit 1"
    )
    assert evento is not None
    assert tuple(evento) == ("directorio", "UPDATE", str(fila["id"]), base.cuentas["alcalde"].id)
    assert (await verificar_cadena_como_admin(conexion_admin, base.cuentas["admin"].id))["ok"] is True

    # Lectura: supervisión ve la fila; la dependencia A también (su nombre coincide); la B no.
    # B-38 (decisión C0 de Erika): supervisión ve el celular completo; secretario y enlace, los últimos 4 dígitos.
    esperado = {
        "organismo": nombre_a,
        "cargo": cargo,
        "nombre": "Persona Ficticia Dos",
        "telefono": "57" + celular,
        "correo": "",
    }
    for clave in ("admin", "alcalde", "ci"):
        r = await cliente_api.get(f"{API}/responsables", headers=_h(base, clave))
        assert r.status_code == 200, r.text
        assert esperado in r.json(), clave
    for clave in ("secA", "enlA"):
        r = await cliente_api.get(f"{API}/responsables", headers=_h(base, clave))
        assert r.status_code == 200, r.text
        assert {**esperado, "telefono": "********" + celular[-4:]} in r.json(), clave
        assert all(x["telefono"] == "" or x["telefono"].startswith("*") for x in r.json()), clave
    r = await cliente_api.get(f"{API}/responsables", headers=_h(base, "secB"))
    assert esperado not in r.json()
    nombre_b = await _nombre_dep(conexion_admin, base.cuentas["secB"].dependencia_id)
    assert {x["organismo"] for x in r.json()} <= {nombre_b}


async def test_la_lista_sale_en_el_orden_de_la_base(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    # Validador (7-dic-2026): con filas de UNA sola dependencia la comparación no detecta un orden invertido
    # (mutación V2 de §16.4 sobrevivía). Se asegura al menos una fila en A y otra en B antes de comparar.
    for clave in ("secA", "secB"):
        nombre = await _nombre_dep(conexion_admin, base.cuentas[clave].dependencia_id)
        r = await cliente_api.put(f"{API}/responsables", headers=_h(base, "admin"), json=_responsable(nombre, _cargo()))
        assert r.status_code == 204, r.text
    filas = await conexion_admin.fetch(
        "select organismo, cargo, nombre, telefono, correo from public.directorio order by organismo, cargo"
    )
    assert len({f["organismo"] for f in filas}) >= 2
    r = await cliente_api.get(f"{API}/responsables", headers=_h(base, "ci"))
    assert r.json() == [dict(f) for f in filas]


@pytest.mark.parametrize("campo", ["organismo", "cargo", "nombre", "telefono", "correo"])
async def test_un_texto_de_mas_de_500_caracteres_se_rechaza_sin_tocar_la_base(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], campo: str
) -> None:
    """Validador (7-dic-2026): el tope ``LARGO_MAXIMO`` solo lo vigilaba ``openapi.json`` (mutación V1 de §16.4)."""
    nombre_a = await _nombre_dep(conexion_admin, base.cuentas["secA"].dependencia_id)
    cargo = _cargo()
    cuerpo = {**_responsable(nombre_a, cargo), campo: "x" * 501}
    antes = await conexion_admin.fetchval("select count(*) from public.audit_log")
    r = await cliente_api.put(f"{API}/responsables", headers=_h(base, "admin"), json=cuerpo)
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos")
    assert await conexion_admin.fetchval("select count(*) from public.audit_log") == antes


@pytest.mark.parametrize(
    ("cambios", "mensaje"),
    [
        ({"organismo": "Dependencia que no existe B-31"}, 'La dependencia "Dependencia que no existe B-31" no existe.'),
        ({"telefono": "12345"}, "El celular debe tener 10 dígitos e iniciar en 3."),
        ({"correo": "alguien@gmail.com"}, "El correo debe ser institucional (@cali.gov.co)."),
        ({"nombre": "Solo", "telefono": "3009998877"}, "Escribe el nombre completo del responsable"),
    ],
)
async def test_la_base_rechaza_datos_invalidos_con_su_mensaje_y_sin_auditoria(
    cliente_api: httpx2.AsyncClient,
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    cambios: dict[str, str],
    mensaje: str,
) -> None:
    nombre_a = await _nombre_dep(conexion_admin, base.cuentas["secA"].dependencia_id)
    antes = int(await conexion_admin.fetchval("select max(id) from public.audit_log"))
    r = await cliente_api.put(
        f"{API}/responsables", headers=_h(base, "admin"), json={**_responsable(nombre_a, _cargo()), **cambios}
    )
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos")
    assert r.json()["detail"].startswith(mensaje)
    assert int(await conexion_admin.fetchval("select max(id) from public.audit_log")) == antes


async def test_celular_o_correo_repetido_en_otro_responsable_responde_409(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    nombre_a = await _nombre_dep(conexion_admin, base.cuentas["secA"].dependencia_id)
    celular = await _celular_libre(conexion_admin)
    correo = f"ficticio.{secrets.token_hex(3)}@cali.gov.co"
    primero = _responsable(nombre_a, _cargo(), nombre="Persona Ficticia Tres", telefono=celular, correo=correo)
    assert (await cliente_api.put(f"{API}/responsables", headers=_h(base, "admin"), json=primero)).status_code == 204
    r = await cliente_api.put(
        f"{API}/responsables",
        headers=_h(base, "admin"),
        json=_responsable(nombre_a, _cargo(), nombre="Persona Ficticia Cuatro", telefono=celular),
    )
    assert (r.status_code, r.json()["detail"]) == (
        409,
        "Ese celular ya está registrado para otro responsable del directorio.",
    )
    r = await cliente_api.put(
        f"{API}/responsables",
        headers=_h(base, "admin"),
        json=_responsable(nombre_a, _cargo(), nombre="Persona Ficticia Cuatro", correo=correo),
    )
    assert (r.status_code, r.json()["detail"]) == (
        409,
        "Ese correo ya está registrado para otro responsable del directorio.",
    )


@pytest.mark.parametrize("clave", ["ci", "secA", "enlA", "secB"])
async def test_solo_admin_y_alcalde_escriben_el_directorio(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], clave: str
) -> None:
    nombre_a = await _nombre_dep(conexion_admin, base.cuentas["secA"].dependencia_id)
    cargo = _cargo()
    r = await cliente_api.put(f"{API}/responsables", headers=_h(base, clave), json=_responsable(nombre_a, cargo))
    assert (r.status_code, r.json()["codigo"]) == (403, "sin_permiso")
    assert await conexion_admin.fetchval("select count(*) from public.directorio where cargo = $1", cargo) == 0


@pytest.mark.parametrize(("clave", "aal"), [("inactivo", "aal2"), ("admin", "aal1"), ("alcalde", "aal1")])
async def test_sin_rol_efectivo_no_lee_ni_escribe(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, clave: str, aal: Aal
) -> None:
    h = _h(base, clave, aal)
    assert (await cliente_api.get(f"{API}/organismos", headers=h)).status_code == 403
    assert (await cliente_api.get(f"{API}/responsables", headers=h)).status_code == 403
    r = await cliente_api.put(f"{API}/responsables", headers=h, json=_responsable("x", _cargo()))
    assert r.status_code == 403


async def test_riesgo_conocido_la_dependencia_no_ve_su_fila_si_el_historico_la_escribe_distinto(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """``dir_read`` compara TEXTO (``04:36-38``) y ``org_oficial`` prefiere el nombre del histórico (``06:24-29``).
    Con «Secretaria de Turismo» (sin tilde) en el histórico y «Secretaría de Turismo» en ``dependencias``, el
    responsable se guarda con el texto del histórico: su ``dependencia_id`` es el correcto (script 32), pero el
    secretario de Turismo NO lo ve. Así funciona hoy en Supabase; el backend no lo cambia (riesgo de B-31 del plan)."""
    turismo = int(
        await conexion_admin.fetchval("select id from public.dependencias where nombre = 'Secretaría de Turismo'")
    )
    await conexion_admin.execute(
        "insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad)"
        " values (2026, 'Secretaria de Turismo', 'Ente ficticio', 'A tiempo')"
    )
    uid = "00000000-0000-4000-8000-0000000000b9"
    await conexion_admin.execute(
        "insert into auth.users (id, email) values ($1::uuid, 'turismo.ficticio@ficticio.test') on conflict do nothing",
        uid,
    )
    await conexion_admin.execute(
        "update public.profiles set rol = 'secretario', dependencia_id = $2, activo = true where id = $1::uuid",
        uid,
        turismo,
    )
    cargo = _cargo()
    r = await cliente_api.put(
        f"{API}/responsables", headers=_h(base, "admin"), json=_responsable("Secretaría de Turismo", cargo)
    )
    assert r.status_code == 204, r.text
    fila = await conexion_admin.fetchrow(
        "select organismo, dependencia_id from public.directorio where cargo = $1", cargo
    )
    assert fila is not None
    assert (fila["organismo"], fila["dependencia_id"]) == ("Secretaria de Turismo", turismo)
    r = await cliente_api.get(f"{API}/responsables", headers=cabecera(token_de(uid, "aal2")))
    assert r.status_code == 200
    assert cargo not in {x["cargo"] for x in r.json()}
