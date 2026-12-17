"""B-33 de punta a punta contra PostgreSQL de PRUEBA: actividad y cruces por la API, con la lista blanca de SQL
ENCENDIDA (``cliente_api``).

Contratos: ``RepositorioActividad`` y ``RepositorioCruces`` (``frontend/src/datos/contratos/index.ts:201-232``).
Permisos de la base: ``profiles_read``, ``acc_read``, ``inf_read``, ``inf_ins`` (``05_actividad_informes.sql:28-36``),
``notif_read``/``notif_ins`` (``04_directorio_notificaciones.sql:43-46``), ``tema_*`` y ``cruce_*``
(``08_cruces_temas.sql:58-61``). Cada prueba usa textos propios (aleatorios) para no chocar con otras.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta

import asyncpg
import httpx2
import pytest

from control_entes.core.sesion import Aal, Sesion
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.actividad.dominio.modelos import FilaInforme, FilaNotificacion
from control_entes.modules.actividad.infraestructura.repositorio_bd import RepositorioActividadBd
from control_entes.modules.cruces.infraestructura.repositorio_bd import RepositorioCrucesBd
from control_entes.shared.errores import SinPermiso
from control_entes.shared.fechas import marca_como_postgresql
from tests.ayudas import cabecera, token_de
from tests.integracion.preparar_bd import BaseDePrueba, verificar_cadena_como_admin

pytestmark = pytest.mark.anyio

ACT = "/api/v1/actividad"
CRU = "/api/v1/cruces"
SUPERVISION = ("admin", "alcalde", "ci")
ACTIVOS = ("admin", "alcalde", "ci", "secA", "enlA")


def _h(base: BaseDePrueba, clave: str, aal: Aal = "aal2") -> dict[str, str]:
    return cabecera(token_de(base.cuentas[clave].id, aal))


def _unico(texto: str) -> str:
    return f"{texto} {secrets.token_hex(4)}"


async def _nombre_dep(con: asyncpg.Connection[asyncpg.Record], dep_id: int | None) -> str:
    assert dep_id is not None
    return str(await con.fetchval("select nombre from public.dependencias where id = $1", dep_id))


async def _ultimo_evento(con: asyncpg.Connection[asyncpg.Record]) -> tuple[object, ...]:
    fila = await con.fetchrow(
        "select tabla, accion, registro_id, usuario from public.audit_log order by id desc limit 1"
    )
    assert fila is not None
    return tuple(fila)


async def _max_auditoria(con: asyncpg.Connection[asyncpg.Record]) -> int:
    return int(await con.fetchval("select coalesce(max(id), 0) from public.audit_log"))


def _sesion(base: BaseDePrueba, clave: str) -> Sesion:
    return Sesion(sub=base.cuentas[clave].id, aal="aal2", vence=datetime.now(UTC) + timedelta(minutes=5))


# --- Perfiles y últimos ingresos (supervisión) ------------------------------------------------------------------------


async def test_supervision_ve_todas_las_cuentas_en_el_orden_de_la_base(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    filas = await conexion_admin.fetch(
        "select id::text as id, email, rol, dependencia_id, activo from public.profiles order by email, id"
    )
    esperado = [dict(f) for f in filas]
    assert len(esperado) >= len(base.cuentas)
    for clave in SUPERVISION:
        r = await cliente_api.get(f"{ACT}/perfiles", headers=_h(base, clave))
        assert r.status_code == 200, r.text
        assert r.json() == esperado, clave


async def test_ultimo_ingreso_de_cada_cuenta_sobre_todas_las_filas(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """El máximo por cuenta, también de una cuenta cuyo último ingreso NO está entre los 1000 más recientes (la 3.0 la
    mostraba sin ingreso: diferencia a propósito, ver ``infraestructura/repositorio_bd.py``)."""
    sec_b = base.cuentas["secB"].id
    await conexion_admin.execute(
        "insert into public.accesos (user_id, created_at) values ($1::uuid, '2020-01-01T10:00:00+00'),"
        " ($1::uuid, '2020-01-02T10:00:00+00')",
        sec_b,
    )
    await conexion_admin.execute(
        "insert into public.accesos (user_id, created_at)"
        " select $1::uuid, now() - make_interval(secs => g) from generate_series(1, 1000) g",
        base.cuentas["alcalde"].id,
    )
    filas = await conexion_admin.fetch("select user_id::text as u, max(created_at) as m from public.accesos group by 1")
    esperado = {f["u"]: marca_como_postgresql(f["m"]) for f in filas}
    r = await cliente_api.get(f"{ACT}/accesos", headers=_h(base, "alcalde"))
    assert r.status_code == 200, r.text
    assert r.json() == esperado
    if not await conexion_admin.fetchval(
        "select exists (select 1 from public.accesos"
        " where user_id = $1::uuid and created_at > '2020-01-02T10:00:00+00')",
        sec_b,
    ):
        assert datetime.fromisoformat(r.json()[sec_b]) == datetime(2020, 1, 2, 10, tzinfo=UTC)


async def test_un_ingreso_registrado_por_la_api_aparece_como_el_ultimo(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba
) -> None:
    assert (await cliente_api.post("/api/v1/identidad/acceso", headers=_h(base, "secA"))).status_code == 204
    r = await cliente_api.get(f"{ACT}/accesos", headers=_h(base, "ci"))
    ultimo = datetime.fromisoformat(r.json()[base.cuentas["secA"].id])
    assert datetime.now(UTC) - ultimo < timedelta(minutes=5)


# --- Notificaciones ---------------------------------------------------------------------------------------------------


async def test_control_interno_registra_y_cada_rol_ve_solo_lo_suyo_con_auditoria(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    nombre_a = await _nombre_dep(conexion_admin, base.cuentas["secA"].dependencia_id)
    nombre_b = await _nombre_dep(conexion_admin, base.cuentas["secB"].dependencia_id)
    mensaje_a, mensaje_b = _unico("PRUEBA B-33 aviso A"), _unico("PRUEBA B-33 aviso B")
    for org, mensaje, canal in ((nombre_a, mensaje_a, "correo"), (nombre_b, mensaje_b, None)):
        cuerpo = {"org": org, "n": 3, "nombre": "Persona Ficticia", "tel": "573001112233", "mensaje": mensaje}
        if canal:
            cuerpo["canal"] = canal
        r = await cliente_api.post(f"{ACT}/notificaciones", headers=_h(base, "ci"), json=cuerpo)
        assert r.status_code == 204, r.text
        fila = await conexion_admin.fetchrow(
            "select id, enviado_por::text as por, dependencia_id, canal, plantilla, correo, n_items"
            " from public.notificaciones where mensaje = $1",
            mensaje,
        )
        assert fila is not None
        assert fila["por"] == base.cuentas["ci"].id  # default auth.uid(): actuó el usuario real
        assert (fila["canal"], fila["plantilla"], fila["correo"], fila["n_items"]) == (canal or "whatsapp", "", "", 3)
        assert await _ultimo_evento(conexion_admin) == (
            "notificaciones",
            "INSERT",
            str(fila["id"]),
            base.cuentas["ci"].id,
        )
    dep_a = await conexion_admin.fetchval(
        "select dependencia_id from public.notificaciones where mensaje = $1", mensaje_a
    )
    assert dep_a == base.cuentas["secA"].dependencia_id  # trg_notif_ids (script 32)
    assert (await verificar_cadena_como_admin(conexion_admin, base.cuentas["admin"].id))["ok"] is True

    def mensajes(r: httpx2.Response) -> set[str]:
        return {n["mensaje"] for n in r.json()}

    for clave in SUPERVISION:
        assert {mensaje_a, mensaje_b} <= mensajes(
            await cliente_api.get(f"{ACT}/notificaciones", headers=_h(base, clave))
        )
    for clave in ("secA", "enlA"):
        r = await cliente_api.get(f"{ACT}/notificaciones", headers=_h(base, clave))
        assert mensaje_a in mensajes(r)
        assert mensaje_b not in mensajes(r)
        assert {n["org"] for n in r.json()} == {nombre_a}
    r = await cliente_api.get(f"{ACT}/notificaciones", headers=_h(base, "ci"))
    nueva = next(n for n in r.json() if n["mensaje"] == mensaje_a)
    assert nueva["usuario"] == base.cuentas["ci"].id
    assert (nueva["org"], nueva["n"], nueva["nombre"], nueva["tel"], nueva["canal"], nueva["tpl"]) == (
        nombre_a,
        3,
        "Persona Ficticia",
        "573001112233",
        "correo",
        "",
    )


async def test_notificaciones_en_el_orden_y_con_el_limite_de_la_3_0(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """300 como máximo, de la más nueva a la más vieja (``index.ts:443-444``)."""
    await conexion_admin.execute(
        "insert into public.notificaciones (organismo, plantilla, mensaje, created_at)"
        " select 'Organismo ficticio B-33', 'x', 'PRUEBA B-33 lote ' || g, now() - make_interval(mins => g)"
        " from generate_series(1, 305) g"
    )
    esperado = await conexion_admin.fetch(
        "select mensaje from public.notificaciones order by created_at desc, id desc limit 300"
    )
    r = await cliente_api.get(f"{ACT}/notificaciones", headers=_h(base, "admin"))
    assert [n["mensaje"] for n in r.json()] == [f["mensaje"] for f in esperado]
    assert len(r.json()) == 300


async def test_canal_que_la_base_no_acepta_responde_422_sin_fila_ni_auditoria(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    antes = await _max_auditoria(conexion_admin)
    mensaje = _unico("PRUEBA B-33 canal")
    r = await cliente_api.post(
        f"{ACT}/notificaciones",
        headers=_h(base, "admin"),
        json={"org": "X", "n": 1, "canal": "sms", "mensaje": mensaje},
    )
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos")
    assert r.json()["detail"] == "El canal de la notificación debe ser «whatsapp» o «correo»."
    assert await conexion_admin.fetchval("select count(*) from public.notificaciones where mensaje = $1", mensaje) == 0
    assert await _max_auditoria(conexion_admin) == antes


async def test_la_base_niega_la_notificacion_de_una_dependencia_aunque_el_filtro_fallara(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Defensa en profundidad: el repositorio llamado SIN la ruta como secretario choca con ``notif_ins``
    (``04:46``)."""
    repo = RepositorioActividadBd(TransaccionesDeUsuario(pool, _sesion(base, "secA")))
    mensaje = _unico("PRUEBA B-33 sin filtro")
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await repo.registrar_notificacion(FilaNotificacion("X", "", "", "", "", 1, "whatsapp", mensaje))
    assert await conexion_admin.fetchval("select count(*) from public.notificaciones where mensaje = $1", mensaje) == 0
    # y las lecturas de supervisión, sin el filtro, solo dan lo propio (profiles_read y acc_read: 05:29, 05:35-36)
    perfiles = await repo.perfiles()
    assert [p.id for p in perfiles] == [base.cuentas["secA"].id]


# --- Informes ---------------------------------------------------------------------------------------------------------


async def test_cada_rol_registra_su_informe_y_ve_los_propios_supervision_todos(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    nombre_a = await _nombre_dep(conexion_admin, base.cuentas["secA"].dependencia_id)
    huellas: dict[str, str] = {}
    for clave in ("secA", "secB", "alcalde"):
        huellas[clave] = _unico("huella-b33-" + clave)
        cuerpo = {"alcance": nombre_a, "vigencias": "2026", "corte": "2026-12-07", "n": 4, "huella": huellas[clave]}
        r = await cliente_api.post(f"{ACT}/informes", headers=_h(base, clave), json=cuerpo)
        assert r.status_code == 204, r.text
        fila = await conexion_admin.fetchrow(
            "select id, generado_por::text as por, corte, dependencia_id from public.informes where huella = $1",
            huellas[clave],
        )
        assert fila is not None
        assert fila["por"] == base.cuentas[clave].id
        assert str(fila["corte"]) == "2026-12-07"
        assert fila["dependencia_id"] == base.cuentas["secA"].dependencia_id  # trg_informes_ids (script 32)
        assert await _ultimo_evento(conexion_admin) == ("informes", "INSERT", str(fila["id"]), base.cuentas[clave].id)

    def vistas(clave: str, r: httpx2.Response) -> set[str]:
        assert r.status_code == 200, (clave, r.text)
        return {i["huella"] for i in r.json()} & set(huellas.values())

    assert vistas("secA", await cliente_api.get(f"{ACT}/informes", headers=_h(base, "secA"))) == {huellas["secA"]}
    assert vistas("secB", await cliente_api.get(f"{ACT}/informes", headers=_h(base, "secB"))) == {huellas["secB"]}
    assert vistas("enlA", await cliente_api.get(f"{ACT}/informes", headers=_h(base, "enlA"))) == set()
    for clave in SUPERVISION:
        assert vistas(clave, await cliente_api.get(f"{ACT}/informes", headers=_h(base, clave))) == set(huellas.values())
    r = await cliente_api.get(f"{ACT}/informes", headers=_h(base, "ci"))
    propio = next(i for i in r.json() if i["huella"] == huellas["secA"])
    assert (propio["usuario"], propio["alcance"], propio["vigencias"], propio["n"]) == (
        base.cuentas["secA"].id,
        nombre_a,
        "2026",
        4,
    )
    assert (await verificar_cadena_como_admin(conexion_admin, base.cuentas["admin"].id))["ok"] is True


async def test_informe_con_corte_vacio_guarda_null_y_con_corte_mal_escrito_422(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    huella = _unico("huella-b33-vacio")
    cuerpo = {"alcance": "Todas las dependencias", "vigencias": "2026", "corte": "", "n": 0, "huella": huella}
    assert (await cliente_api.post(f"{ACT}/informes", headers=_h(base, "enlA"), json=cuerpo)).status_code == 204
    fila = await conexion_admin.fetchrow("select corte, dependencia_id from public.informes where huella = $1", huella)
    assert fila is not None
    assert (fila["corte"], fila["dependencia_id"]) == (None, None)  # «todas» no tiene pareja (32:113)
    antes = await _max_auditoria(conexion_admin)
    r = await cliente_api.post(f"{ACT}/informes", headers=_h(base, "enlA"), json={**cuerpo, "corte": "07/12/2026"})
    assert (r.status_code, r.json()["codigo"]) == (422, "datos_invalidos")
    assert await _max_auditoria(conexion_admin) == antes


async def test_la_base_firma_el_informe_con_quien_actua_aunque_se_llame_sin_la_ruta(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    huella = _unico("huella-b33-repo")
    repo = RepositorioActividadBd(TransaccionesDeUsuario(pool, _sesion(base, "secB")))
    await repo.registrar_informe(FilaInforme("Todas las dependencias", "2026", None, 1, huella))
    por = await conexion_admin.fetchval("select generado_por::text from public.informes where huella = $1", huella)
    assert por == base.cuentas["secB"].id


# --- Cruces -----------------------------------------------------------------------------------------------------------


async def test_supervision_guarda_cambia_y_borra_un_tema_con_firma_y_auditoria(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    llave = _unico("2026|2026000000001|OFICIO No. 01/26 ?#|Dependencia")  # «/», «?» y «#»: por eso va en el cuerpo
    r = await cliente_api.put(f"{CRU}/temas", headers=_h(base, "alcalde"), json={"llave": llave, "tema": "fiscal"})
    assert r.status_code == 204, r.text
    fila = await conexion_admin.fetchrow("select id, tema, usuario from public.tema_manual where row_key = $1", llave)
    assert fila is not None
    assert (fila["tema"], fila["usuario"]) == ("fiscal", "alcalde.ficticio@ficticio.test")  # firmar_decision (08:33)
    assert await _ultimo_evento(conexion_admin) == (
        "tema_manual",
        "INSERT",
        str(fila["id"]),
        base.cuentas["alcalde"].id,
    )

    r = await cliente_api.put(f"{CRU}/temas", headers=_h(base, "ci"), json={"llave": llave, "tema": "obras"})
    assert r.status_code == 204, r.text
    fila2 = await conexion_admin.fetchrow("select id, tema, usuario from public.tema_manual where row_key = $1", llave)
    assert fila2 is not None
    assert (fila2["id"], fila2["tema"], fila2["usuario"]) == (fila["id"], "obras", "ci.ficticio@ficticio.test")
    assert await _ultimo_evento(conexion_admin) == ("tema_manual", "UPDATE", str(fila["id"]), base.cuentas["ci"].id)

    for clave in ACTIVOS:
        r = await cliente_api.get(f"{CRU}/temas", headers=_h(base, clave))
        assert r.status_code == 200, r.text
        assert r.json()[llave]["tema"] == "obras", clave
        assert r.json()[llave]["usuario"] == "ci.ficticio@ficticio.test"

    r = await cliente_api.put(f"{CRU}/temas", headers=_h(base, "admin"), json={"llave": llave, "tema": ""})
    assert r.status_code == 204, r.text
    assert await conexion_admin.fetchval("select count(*) from public.tema_manual where row_key = $1", llave) == 0
    assert await _ultimo_evento(conexion_admin) == ("tema_manual", "DELETE", str(fila["id"]), base.cuentas["admin"].id)
    assert llave not in (await cliente_api.get(f"{CRU}/temas", headers=_h(base, "secA"))).json()
    # borrar algo que no existe no es un error (como la 3.0)
    r = await cliente_api.put(f"{CRU}/temas", headers=_h(base, "admin"), json={"llave": llave, "tema": ""})
    assert r.status_code == 204
    assert (await verificar_cadena_como_admin(conexion_admin, base.cuentas["admin"].id))["ok"] is True


async def test_supervision_confirma_y_quita_una_revision_y_todos_la_leen(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    clave_cruce = _unico("ID|radicado:2026EE0001")
    cuerpo = {"clave": clave_cruce, "estado": "confirmado", "nota": "Revisado en comité"}
    assert (await cliente_api.put(f"{CRU}/revisiones", headers=_h(base, "admin"), json=cuerpo)).status_code == 204
    r = await cliente_api.get(f"{CRU}/revisiones", headers=_h(base, "enlA"))
    assert r.status_code == 200
    revision = r.json()[clave_cruce]
    assert (revision["estado"], revision["nota"], revision["usuario"]) == (
        "confirmado",
        "Revisado en comité",
        "admin.ficticio@ficticio.test",
    )
    datetime.fromisoformat(revision["ts"])
    r = await cliente_api.put(
        f"{CRU}/revisiones", headers=_h(base, "ci"), json={"clave": clave_cruce, "estado": "descartado"}
    )
    assert r.status_code == 204
    fila = await conexion_admin.fetchrow("select estado, nota from public.cruce_revision where clave = $1", clave_cruce)
    assert fila is not None
    assert tuple(fila) == ("descartado", "")
    r = await cliente_api.put(
        f"{CRU}/revisiones", headers=_h(base, "alcalde"), json={"clave": clave_cruce, "estado": ""}
    )
    assert r.status_code == 204
    assert (
        await conexion_admin.fetchval("select count(*) from public.cruce_revision where clave = $1", clave_cruce) == 0
    )


async def test_lecturas_de_cruces_iguales_a_la_base(
    cliente_api: httpx2.AsyncClient, base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    await conexion_admin.execute(
        "insert into public.cruce_revision (clave, estado, nota) values ($1, 'descartado', '')", _unico("ID|b33")
    )
    filas = await conexion_admin.fetch("select clave, estado, nota, usuario, updated_at from public.cruce_revision")
    r = await cliente_api.get(f"{CRU}/revisiones", headers=_h(base, "secB"))
    assert r.json() == {
        f["clave"]: {
            "estado": f["estado"],
            "nota": f["nota"],
            "usuario": f["usuario"],
            "ts": marca_como_postgresql(f["updated_at"]),
        }
        for f in filas
    }


@pytest.mark.parametrize(
    ("ruta", "cuerpo", "mensaje"),
    [
        ("temas", {"tema": "inventado"}, "El tema elegido no es uno de los temas de la clasificación."),
        (
            "revisiones",
            {"estado": "pendiente"},
            "La revisión de un cruce debe ser «confirmado» o «descartado» (vacío la quita).",
        ),
    ],
)
async def test_un_valor_que_la_base_no_acepta_responde_422_sin_auditoria(
    cliente_api: httpx2.AsyncClient,
    base: BaseDePrueba,
    conexion_admin: asyncpg.Connection[asyncpg.Record],
    ruta: str,
    cuerpo: dict[str, str],
    mensaje: str,
) -> None:
    antes = await _max_auditoria(conexion_admin)
    llave = {"llave": _unico("k")} if ruta == "temas" else {"clave": _unico("k")}
    r = await cliente_api.put(f"{CRU}/{ruta}", headers=_h(base, "admin"), json={**llave, **cuerpo})
    assert (r.status_code, r.json()["codigo"], r.json()["detail"]) == (422, "datos_invalidos", mensaje)
    assert await _max_auditoria(conexion_admin) == antes


async def test_la_base_niega_escribir_cruces_a_una_dependencia_aunque_el_filtro_fallara(
    pool: asyncpg.Pool[asyncpg.Record], base: BaseDePrueba, conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """``tema_write``/``cruce_write`` (``08:59``, ``:61``): sin la ruta, como enlace, el insert se niega y el borrado
    no ve la fila (0 borradas)."""
    llave = _unico("2026|sin|filtro|X")
    await conexion_admin.execute("insert into public.tema_manual (row_key, tema) values ($1, 'fiscal')", llave)
    repo = RepositorioCrucesBd(TransaccionesDeUsuario(pool, _sesion(base, "enlA")))
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await repo.guardar_tema(_unico("otra"), "fiscal")
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await repo.guardar_revision(_unico("otra"), "confirmado", "")
    await conexion_admin.execute("insert into public.cruce_revision (clave, estado) values ($1, 'descartado')", llave)
    with pytest.raises(SinPermiso, match="No tiene permiso para editar los temas"):
        await repo.quitar_tema(llave)
    with pytest.raises(SinPermiso, match="No tiene permiso para editar los cruces"):
        await repo.quitar_revision(llave)
    await repo.quitar_tema(_unico("no-estaba"))  # quitar lo que no estaba guardado es normal
    await repo.quitar_revision(_unico("no-estaba"))
    assert await conexion_admin.fetchval("select tema from public.tema_manual where row_key = $1", llave) == "fiscal"
    assert await conexion_admin.fetchval("select 1 from public.cruce_revision where clave = $1", llave) == 1
    assert llave in await repo.temas()  # leer sí puede (tema_read, 08:58)
