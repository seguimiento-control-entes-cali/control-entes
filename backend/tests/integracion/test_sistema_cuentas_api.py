"""B-37 de punta a punta contra PostgreSQL de PRUEBA: lo que ``sistema`` y ``cuentas`` leen y escriben POR LA BASE,
como el usuario (``set local role authenticated``), con la lista blanca de SQL ENCENDIDA.

Las Edge Functions están simuladas (``tests/ayudas_funciones.py``, inyectadas en ``cliente_api``): aquí se prueba la
parte de base. Permisos: ``config_read`` y ``config_write`` (``01_schema.sql:338-339``), ``profiles_read`` y
``profiles_upd`` (``01:346-351``), ``registrar_error_app`` (``17_respaldos_y_monitoreo.sql:50-63``),
``eventos_leer`` y ``eventos_revisar`` (``17:40-46``) y ``hcargas_read`` (``16_carga_excel.sql:26-27``).
La base es la compartida de la sesión de pruebas: todo lo que se cambia aquí se deja como estaba (configuración) o es
propio de este archivo (evento y cuenta nuevos).
"""

from __future__ import annotations

import json
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import asyncpg
import httpx2
import pytest

from control_entes.core.sesion import Sesion
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.cuentas.dominio.modelos import (
    MENSAJE_ACTIVAR,
    MENSAJE_DEPENDENCIA,
    MENSAJE_PROPIA,
    CambioCuenta,
)
from control_entes.modules.cuentas.infraestructura.repositorio_bd import RepositorioCuentasBd
from control_entes.modules.sistema.dominio.modelos import CAMPOS_CONFIGURACION, CambiosConfiguracion
from control_entes.modules.sistema.infraestructura.repositorio_bd import RepositorioSistemaBd
from control_entes.shared.errores import NoEncontrado, SinPermiso
from control_entes.shared.fechas import marca_como_postgresql
from tests.ayudas import cabecera, token_de
from tests.integracion.preparar_bd import BaseDePrueba, verificar_cadena_como_admin

pytestmark = pytest.mark.anyio

SISTEMA = "/api/v1/sistema"
CUENTAS = "/api/v1/cuentas"
LECTORES = ["admin", "alcalde", "ci", "secA", "enlA", "secB"]
NO_ADMIN = ["alcalde", "ci", "secA", "enlA", "secB"]


def _h(base: BaseDePrueba, clave: str) -> dict[str, str]:
    return cabecera(token_de(base.cuentas[clave].id))


def _sesion(base: BaseDePrueba, clave: str) -> Sesion:
    return Sesion(sub=base.cuentas[clave].id, aal="aal2", vence=datetime.now(UTC) + timedelta(minutes=5))


def _iso(valor: Any) -> Any:
    return marca_como_postgresql(valor) if isinstance(valor, datetime) else valor


# --- Configuración -----------------------------------------------------------------------------------------------


@pytest.mark.parametrize("clave", LECTORES)
async def test_cada_rol_lee_la_configuracion_con_las_columnas_instaladas(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], clave: str
) -> None:
    fila = await conexion_admin.fetchrow("select * from public.config where id = 1")
    assert fila is not None
    esperado = {c: _iso(fila[c]) for c in CAMPOS_CONFIGURACION if c in dict(fila.items())}
    r = await cliente_api.get(f"{SISTEMA}/configuracion", headers=_h(base, clave))
    assert r.status_code == 200, r.text
    assert r.json() == esperado


async def test_el_admin_guarda_la_configuracion_y_queda_en_la_auditoria(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    antes = await conexion_admin.fetchrow("select dias_rojo, correo_disciplinario from public.config where id = 1")
    assert antes is not None
    nuevo = 7 if antes["dias_rojo"] != 7 else 8
    try:
        auditadas = "select count(*) from public.audit_log where tabla = 'config'"
        habia = await conexion_admin.fetchval(auditadas)
        r = await cliente_api.patch(
            f"{SISTEMA}/configuracion",
            headers=_h(base, "admin"),
            json={"dias_rojo": nuevo, "correo_disciplinario": "  disciplinario.ficticio@cali.gov.co "},
        )
        assert r.status_code == 204, r.text
        despues = await conexion_admin.fetchrow(
            "select dias_rojo, correo_disciplinario from public.config where id = 1"
        )
        assert despues is not None
        assert (despues["dias_rojo"], despues["correo_disciplinario"]) == (nuevo, "disciplinario.ficticio@cali.gov.co")
        # B-51: una tarjeta guardada es UNA fila de auditoría, como con la 3.0 (antes, una por columna)
        assert await conexion_admin.fetchval(auditadas) == habia + 1
        r = await cliente_api.patch(f"{SISTEMA}/configuracion", headers=_h(base, "admin"), json={"dias_rojo": 31})
        assert (r.status_code, r.json()["detail"]) == (422, "Los días deben estar entre 1 y 30")
        for clave in NO_ADMIN:
            r = await cliente_api.patch(f"{SISTEMA}/configuracion", headers=_h(base, clave), json={"dias_rojo": 9})
            assert r.status_code == 403, clave
        assert await conexion_admin.fetchval("select dias_rojo from public.config where id = 1") == nuevo
    finally:
        await conexion_admin.execute(
            "update public.config set dias_rojo = $1, correo_disciplinario = $2 where id = 1",
            antes["dias_rojo"],
            antes["correo_disciplinario"],
        )
    cadena = await verificar_cadena_como_admin(conexion_admin, base.cuentas["admin"].id)
    assert cadena["ok"] is True


async def test_el_admin_guarda_la_casilla_del_68_y_queda_en_la_auditoria(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Validador del PR #280: «Enviar también a las dependencias» (script 68) se guarda DE VERDAD en la base, con la
    misma tarjeta (activo y correo del enlace) en UNA fila de auditoría; antes ninguna prueba lo detectaba si el
    repositorio ignoraba el campo."""
    sql = "select avisos_req_activo, avisos_req_copia_ci, avisos_req_a_dependencias from public.config where id = 1"
    antes = await conexion_admin.fetchrow(sql)
    assert antes is not None
    assert antes["avisos_req_a_dependencias"] is False  # el 68 nace apagado: solo al enlace de Control Interno
    try:
        auditadas = "select count(*) from public.audit_log where tabla = 'config'"
        habia = await conexion_admin.fetchval(auditadas)
        r = await cliente_api.patch(
            f"{SISTEMA}/configuracion",
            headers=_h(base, "admin"),
            json={
                "avisos_req_activo": True,
                "avisos_req_copia_ci": "enlace.ficticio@cali.gov.co",
                "avisos_req_a_dependencias": True,
            },
        )
        assert r.status_code == 204, r.text
        despues = await conexion_admin.fetchrow(sql)
        assert despues is not None
        assert tuple(despues) == (True, "enlace.ficticio@cali.gov.co", True)
        assert await conexion_admin.fetchval(auditadas) == habia + 1
        # Solo la casilla, de vuelta a false: lo demás no cambia
        r = await cliente_api.patch(
            f"{SISTEMA}/configuracion", headers=_h(base, "admin"), json={"avisos_req_a_dependencias": False}
        )
        assert r.status_code == 204, r.text
        final = await conexion_admin.fetchrow(sql)
        assert final is not None
        assert tuple(final) == (True, "enlace.ficticio@cali.gov.co", False)
        for clave in NO_ADMIN:
            r = await cliente_api.patch(
                f"{SISTEMA}/configuracion", headers=_h(base, clave), json={"avisos_req_a_dependencias": True}
            )
            assert r.status_code == 403, clave
        assert (
            await conexion_admin.fetchval("select avisos_req_a_dependencias from public.config where id = 1") is False
        )
    finally:
        await conexion_admin.execute(
            "update public.config set avisos_req_activo = $1, avisos_req_copia_ci = $2, avisos_req_a_dependencias = $3"
            " where id = 1",
            antes["avisos_req_activo"],
            antes["avisos_req_copia_ci"],
            antes["avisos_req_a_dependencias"],
        )


async def test_el_repositorio_sin_la_ruta_choca_con_config_write(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Defensa en profundidad: llamado como alcalde SIN pasar por la ruta, ``config_write`` no deja actualizar."""
    antes = await conexion_admin.fetchval("select dias_rojo from public.config where id = 1")
    repo = RepositorioSistemaBd(TransaccionesDeUsuario(pool, _sesion(base, "alcalde")))
    with pytest.raises(SinPermiso):
        await repo.guardar_configuracion(CambiosConfiguracion(dias_rojo=12 if antes != 12 else 13))
    assert await conexion_admin.fetchval("select dias_rojo from public.config where id = 1") == antes


# --- Errores del navegador y salud del sistema ----------------------------------------------------------------


@pytest.mark.parametrize("clave", ["enlA", "inactivo"])
async def test_registrar_error_con_el_correo_de_quien_lo_envia(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], clave: str
) -> None:
    marca = f"PRUEBA B-37 error {secrets.token_hex(4)}"
    r = await cliente_api.post(
        f"{SISTEMA}/errores", headers=_h(base, clave), json={"mensaje": marca, "detalle": {"pantalla": "Ñandú"}}
    )
    assert r.status_code == 204, r.text
    fila = await conexion_admin.fetchrow(
        "select origen, nivel, usuario, detalle::text as detalle from public.eventos_sistema where mensaje = $1", marca
    )
    assert fila is not None
    correo = await conexion_admin.fetchval(
        "select email from public.profiles where id = $1::uuid", base.cuentas[clave].id
    )
    assert (fila["origen"], fila["nivel"], fila["usuario"]) == ("app", "error", correo)
    assert json.loads(fila["detalle"]) == {"pantalla": "Ñandú"}


async def test_eventos_sin_revisar_y_marcar_revisado(
    cliente_api: httpx2.AsyncClient,
    pool: asyncpg.Pool[asyncpg.Record],
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    evento = int(
        await conexion_admin.fetchval(
            "insert into public.eventos_sistema (origen, nivel, mensaje, detalle) values"
            " ('respaldo', 'aviso', 'PRUEBA B-37 evento', '{\"error\": \"copia ficticia\"}'::jsonb) returning id"
        )
    )
    info = int(
        await conexion_admin.fetchval(
            "insert into public.eventos_sistema (origen, nivel, mensaje) values"
            " ('respaldo', 'info', 'PRUEBA B-37 info') returning id"
        )
    )
    admin = _h(base, "admin")
    r = await cliente_api.get(f"{SISTEMA}/eventos", headers=admin)
    assert r.status_code == 200, r.text
    lista = r.json()
    assert len(lista) <= 20
    (mio,) = [e for e in lista if e["id"] == evento]
    assert mio["detalle"] == {"error": "copia ficticia"}
    assert (mio["origen"], mio["nivel"], mio["usuario"]) == ("respaldo", "aviso", None)
    assert all(e["id"] != info for e in lista)  # los «info» no se muestran
    for clave in NO_ADMIN:
        assert (await cliente_api.get(f"{SISTEMA}/eventos", headers=_h(base, clave))).status_code == 403
    # Defensa en profundidad: como alcalde, sin pasar por la ruta, eventos_revisar no deja ver la fila → 404.
    with pytest.raises(NoEncontrado):
        await RepositorioSistemaBd(TransaccionesDeUsuario(pool, _sesion(base, "alcalde"))).marcar_revisado(evento)
    assert await conexion_admin.fetchval("select revisado from public.eventos_sistema where id = $1", evento) is False
    r = await cliente_api.patch(f"{SISTEMA}/eventos/{evento}", headers=admin, json={"revisado": True})
    assert r.status_code == 204, r.text
    assert await conexion_admin.fetchval("select revisado from public.eventos_sistema where id = $1", evento) is True
    r = await cliente_api.get(f"{SISTEMA}/eventos", headers=admin)
    assert all(e["id"] != evento for e in r.json())


@pytest.mark.parametrize("clave", ["admin", "alcalde", "ci"])
async def test_ultimas_cargas_como_en_la_base(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record], clave: str
) -> None:
    filas = await conexion_admin.fetch(
        "select created_at, vigencias, registros, usuario from public.historico_cargas"
        " order by created_at desc, id desc limit 5"
    )
    r = await cliente_api.get(f"{SISTEMA}/cargas", headers=_h(base, clave))
    assert r.status_code == 200, r.text
    assert r.json() == [
        {
            "created_at": marca_como_postgresql(f["created_at"]),
            "vigencias": None if f["vigencias"] is None else list(f["vigencias"]),
            "registros": f["registros"],
            "usuario": f["usuario"],
        }
        for f in filas
    ]


# --- Cuentas ----------------------------------------------------------------------------------------------------


async def test_lista_de_cuentas_por_correo_con_los_campos_del_contrato(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    filas = await conexion_admin.fetch(
        "select id, email, nombre, rol, dependencia_id, activo from public.profiles order by email, id"
    )
    r = await cliente_api.get(CUENTAS, headers=_h(base, "admin"))
    assert r.status_code == 200, r.text
    assert r.json() == [
        {
            "id": str(f["id"]),
            "email": f["email"] or "",
            "nombre": f["nombre"] or "",
            "rol": f["rol"],
            "dependencia_id": f["dependencia_id"],
            "activo": f["activo"],
        }
        for f in filas
    ]
    for clave in NO_ADMIN:
        assert (await cliente_api.get(CUENTAS, headers=_h(base, clave))).status_code == 403


async def test_guardar_una_cuenta_y_sus_barreras(
    cliente_api: httpx2.AsyncClient,
    pool: asyncpg.Pool[asyncpg.Record],
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    uid = "00000000-0000-4000-8000-0000000b3701"
    await conexion_admin.execute(
        "insert into auth.users (id, email) values ($1::uuid, 'cuenta.b37@ficticio.test')", uid
    )
    try:
        fila = await conexion_admin.fetchrow("select rol, activo from public.profiles where id = $1::uuid", uid)
        assert fila is not None
        assert fila["activo"] is False  # nace inactiva (handle_new_user: correo que no es @cali.gov.co)
        dep_a = base.cuentas["secA"].dependencia_id
        admin = _h(base, "admin")
        maximo = int(await conexion_admin.fetchval("select coalesce(max(id), 0) from public.audit_log"))
        r = await cliente_api.patch(
            f"{CUENTAS}/{uid}", headers=admin, json={"rol": "secretario", "dependencia_id": dep_a, "activo": False}
        )
        assert r.status_code == 204, r.text
        fila = await conexion_admin.fetchrow(
            "select rol, dependencia_id, activo from public.profiles where id = $1::uuid", uid
        )
        assert fila is not None
        assert (fila["rol"], fila["dependencia_id"], fila["activo"]) == ("secretario", dep_a, False)
        auditoria = await conexion_admin.fetchrow(
            "select tabla, accion, usuario from public.audit_log where id > $1 order by id desc limit 1", maximo
        )
        assert auditoria is not None
        assert (auditoria["tabla"], auditoria["accion"]) == ("profiles", "UPDATE")
        # Activar una inactiva por la base saltaría el aseguramiento de gestion-cuentas (L-53): 422.
        r = await cliente_api.patch(
            f"{CUENTAS}/{uid}", headers=admin, json={"rol": "secretario", "dependencia_id": dep_a, "activo": True}
        )
        assert (r.status_code, r.json()["detail"]) == (422, MENSAJE_ACTIVAR)
        r = await cliente_api.patch(
            f"{CUENTAS}/{uid}", headers=admin, json={"rol": "enlace", "dependencia_id": 999999999, "activo": False}
        )
        assert (r.status_code, r.json()["detail"]) == (422, MENSAJE_DEPENDENCIA)
        assert await conexion_admin.fetchval("select activo from public.profiles where id = $1::uuid", uid) is False
        for clave in NO_ADMIN:
            r = await cliente_api.patch(
                f"{CUENTAS}/{uid}",
                headers=_h(base, clave),
                json={"rol": "admin", "dependencia_id": None, "activo": False},
            )
            assert r.status_code == 403, clave
        # Defensa en profundidad: como Control Interno (ve todas las cuentas, 01:347-348) SIN la ruta: profiles_upd
        # no deja actualizar. «select … for update» exige también la política de UPDATE, así que la fila ni siquiera
        # se ve para bloquearla: la cuenta «no existe» para quien no puede cambiarla (404, sin cambio).
        repo = RepositorioCuentasBd(TransaccionesDeUsuario(pool, _sesion(base, "ci")))
        with pytest.raises(NoEncontrado):
            await repo.guardar(
                CambioCuenta(id=uid, rol="admin", dependencia_id=None, activo=False), base.cuentas["ci"].id
            )
        assert await conexion_admin.fetchval("select rol from public.profiles where id = $1::uuid", uid) == "secretario"
    finally:
        await conexion_admin.execute("delete from auth.users where id = $1::uuid", uid)


async def test_guardar_una_cuenta_ya_activa_y_desactivarla_por_la_base(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Validador B-37: lo que el PATCH SÍ debe poder hacer por la base, también con el script 48
    (``trg_profiles_activar_guard`` solo frena el PASO a activo de authenticated): cambiar la dependencia de una cuenta
    YA activa enviando ``activo: true`` (true → true) y desactivarla (true → false). Cuenta propia de esta prueba."""
    uid = "00000000-0000-4000-8000-0000000b3702"
    await conexion_admin.execute(
        "insert into auth.users (id, email) values ($1::uuid, 'cuenta.b37.activa@ficticio.test')", uid
    )
    try:
        dep_a = base.cuentas["secA"].dependencia_id
        dep_b = base.cuentas["secB"].dependencia_id
        # Se activa como dueño de la base (lo que haría gestion-cuentas con service_role), no por el backend.
        await conexion_admin.execute(
            "update public.profiles set rol = 'enlace', dependencia_id = $2, activo = true where id = $1::uuid",
            uid,
            dep_a,
        )
        admin = _h(base, "admin")
        r = await cliente_api.patch(
            f"{CUENTAS}/{uid}", headers=admin, json={"rol": "enlace", "dependencia_id": dep_b, "activo": True}
        )
        assert r.status_code == 204, r.text
        fila = await conexion_admin.fetchrow(
            "select dependencia_id, activo from public.profiles where id = $1::uuid", uid
        )
        assert fila is not None
        assert (fila["dependencia_id"], fila["activo"]) == (dep_b, True)
        r = await cliente_api.patch(
            f"{CUENTAS}/{uid}", headers=admin, json={"rol": "enlace", "dependencia_id": dep_b, "activo": False}
        )
        assert r.status_code == 204, r.text
        assert await conexion_admin.fetchval("select activo from public.profiles where id = $1::uuid", uid) is False
        # Y de nuevo a activa por el PATCH: 422 del backend, antes de llegar a la base (ni al disparador del 48).
        r = await cliente_api.patch(
            f"{CUENTAS}/{uid}", headers=admin, json={"rol": "enlace", "dependencia_id": dep_b, "activo": True}
        )
        assert (r.status_code, r.json()["detail"]) == (422, MENSAJE_ACTIVAR)
        assert await conexion_admin.fetchval("select activo from public.profiles where id = $1::uuid", uid) is False
    finally:
        await conexion_admin.execute("delete from auth.users where id = $1::uuid", uid)


async def test_el_admin_no_se_quita_el_rol_ni_se_desactiva(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    yo = base.cuentas["admin"]
    for cuerpo in (
        {"rol": "enlace", "dependencia_id": yo.dependencia_id, "activo": True},
        {"rol": "admin", "dependencia_id": yo.dependencia_id, "activo": False},
    ):
        r = await cliente_api.patch(f"{CUENTAS}/{yo.id}", headers=_h(base, "admin"), json=cuerpo)
        assert (r.status_code, r.json()["detail"]) == (422, MENSAJE_PROPIA)
    fila = await conexion_admin.fetchrow("select rol, activo from public.profiles where id = $1::uuid", yo.id)
    assert fila is not None
    assert (fila["rol"], fila["activo"]) == ("admin", True)


async def test_proxys_llegan_a_la_funcion_simulada_solo_como_admin(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba
) -> None:
    """Con la base real (perfiles leídos de ``profiles``): el filtro deja pasar solo al admin activo con aal2."""
    r = await cliente_api.post(f"{SISTEMA}/respaldos", headers=_h(base, "admin"))
    assert (r.status_code, r.json()) == (200, {"registros": 10, "kb": 1})
    r = await cliente_api.post(f"{SISTEMA}/respaldos", headers=cabecera(token_de(base.cuentas["admin"].id, "aal1")))
    assert r.status_code == 403
    r = await cliente_api.post(f"{SISTEMA}/respaldos", headers=_h(base, "inactivo"))
    assert r.status_code == 403
