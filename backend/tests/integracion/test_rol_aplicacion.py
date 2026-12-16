"""B-20: el script supabase/37_rol_aplicacion.sql, probado en PostgreSQL REAL (versión en ``show server_version``).

La misma batería corre en PGlite desde la raíz (``tests/rol-aplicacion.test.mjs``).
Hallazgo V-03 (observación del validador): ``ce_app`` puede ejecutar, sin cambiar de rol, las funciones que PUBLIC puede
ejecutar (desde el script 45, ninguna security definer). Aquí se listan TODAS y se comprueba qué hace cada una sin
usuario; una nueva obliga a revisar esta lista.
"""

from __future__ import annotations

import re
from collections.abc import AsyncIterator
from urllib.parse import unquote, urlsplit

import asyncpg
import pytest

from tests.integracion.preparar_bd import RAIZ_REPOSITORIO, BaseDePrueba

pytestmark = pytest.mark.anyio

SCRIPT_37 = (RAIZ_REPOSITORIO / "supabase" / "37_rol_aplicacion.sql").read_text(encoding="utf-8")
# La primera consulta de verificación del script (una fila, todas las columnas en true)
_i = SCRIPT_37.index("select\n  exists (select 1 from pg_roles where rolname = 'ce_app')")
VERIFICACION_37 = SCRIPT_37[_i : SCRIPT_37.index(";\n", _i)]

CINCO_Y_DOS_PRIVILEGIADAS = (
    "cargar_historico",
    "sembrar_desde_historico",
    "pm_importar",
    "pm_revisar_avance",
    "pm_eliminar_plan",
    "cerrar_requerimiento",
    "pm_enviar_formulacion",
)


@pytest.fixture
async def como_app(base: BaseDePrueba) -> AsyncIterator[asyncpg.Connection[asyncpg.Record]]:
    """Conexión como ce_app, SIN cambiar de rol (autocommit: cada consulta es una sentencia suelta)."""
    con = await asyncpg.connect(base.url_app)
    try:
        yield con
    finally:
        await con.close()


async def _verificacion(con: asyncpg.Connection[asyncpg.Record]) -> dict[str, bool]:
    fila = await con.fetchrow(VERIFICACION_37)
    assert fila is not None
    return dict(fila.items())


async def test_la_verificacion_del_script_sale_toda_en_true(conexion_admin: asyncpg.Connection[asyncpg.Record]) -> None:
    resultado = await _verificacion(conexion_admin)
    assert len(resultado) == 16
    assert {
        "ce_app_sin_ajustes_propios",
        "authenticated_sin_ajustes_peligrosos",
        "sin_ajustes_peligrosos_para_todos_los_roles",
        "sin_crear_en_otros_esquemas",
    } <= set(resultado)
    assert all(v is True for v in resultado.values()), resultado


async def test_el_script_es_idempotente(conexion_admin: asyncpg.Connection[asyncpg.Record]) -> None:
    for _ in range(2):
        await conexion_admin.execute(SCRIPT_37)
    assert all((await _verificacion(conexion_admin)).values())


def test_el_script_no_trae_contrasena_ni_secretos() -> None:
    sin_comentarios = "\n".join(linea for linea in SCRIPT_37.splitlines() if not linea.lstrip().startswith("--"))
    assert not re.search(r"\bpassword\b|\bencrypted\b", sin_comentarios, re.IGNORECASE)
    assert "service_role" not in sin_comentarios
    assert "sb_secret" not in SCRIPT_37


async def test_atributos_del_rol(conexion_admin: asyncpg.Connection[asyncpg.Record]) -> None:
    r = await conexion_admin.fetchrow(
        "select rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication, rolinherit"
        " from pg_roles where rolname = 'ce_app'"
    )
    assert r is not None
    assert dict(r) == {
        "rolcanlogin": True,
        "rolsuper": False,
        "rolbypassrls": False,
        "rolcreatedb": False,
        "rolcreaterole": False,
        "rolreplication": False,
        "rolinherit": False,
    }
    miembro_de = [
        x["rolname"]
        for x in await conexion_admin.fetch(
            "select g.rolname from pg_auth_members m join pg_roles g on g.oid = m.roleid"
            " join pg_roles u on u.oid = m.member where u.rolname = 'ce_app'"
        )
    ]
    assert miembro_de == ["authenticated"]


async def test_sin_cambiar_de_rol_no_lee_ninguna_tabla_ni_vista(
    como_app: asyncpg.Connection[asyncpg.Record], conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    consultas = await conexion_admin.fetch(
        "select format('select count(*) from %I.%I', n.nspname, c.relname) as q"
        " from pg_class c join pg_namespace n on n.oid = c.relnamespace"
        " where n.nspname in ('public', 'auth', 'storage') and c.relkind in ('r', 'p', 'v', 'm', 'f') order by 1"
    )
    assert len(consultas) >= 27
    for fila in consultas:
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await como_app.fetchval(fila["q"])


async def test_sin_cambiar_de_rol_no_escribe_ni_crea_nada(como_app: asyncpg.Connection[asyncpg.Record]) -> None:
    for sentencia in (
        "insert into public.config default values",
        "update public.config set dias_rojo = 1",
        "delete from public.audit_log",
        "truncate public.requerimientos",
        "create table public.intruso (x int)",
        "create schema intruso",
    ):
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await como_app.execute(sentencia)


async def test_no_ejecuta_las_funciones_privilegiadas_sin_cambiar_de_rol(
    como_app: asyncpg.Connection[asyncpg.Record], conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    llamadas = await conexion_admin.fetch(
        """
        select p.proname,
               'select * from ' || p.oid::regproc::text || '(' || coalesce(
                 (select string_agg('null::' || format_type(a, null), ', ')
                    from unnest(string_to_array(p.proargtypes::text, ' ')::oid[]) as a where p.proargtypes::text <> ''),
                 '') || ')' as llamada
          from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname = any ($1::text[]) and p.prokind = 'f'
        """,
        list(CINCO_Y_DOS_PRIVILEGIADAS),
    )
    assert {f["proname"] for f in llamadas} == set(CINCO_Y_DOS_PRIVILEGIADAS)
    for f in llamadas:
        with pytest.raises(asyncpg.InsufficientPrivilegeError, match=r"permiso denegado|permission denied"):
            await como_app.fetch(f["llamada"])


async def test_solo_puede_cambiarse_a_authenticated(como_app: asyncpg.Connection[asyncpg.Record]) -> None:
    async with como_app.transaction():
        await como_app.execute("set local role authenticated")
        assert await como_app.fetchval("select current_user") == "authenticated"
    for rol in ("anon", "service_role", "postgres", "pg_read_all_data"):
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            async with como_app.transaction():
                await como_app.execute(f"set local role {rol}")  # nombres fijos de esta prueba, sin entrada externa


async def test_cambiado_a_authenticated_sin_usuario_la_rls_no_deja_ver_nada(
    como_app: asyncpg.Connection[asyncpg.Record],
) -> None:
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await como_app.fetchval("select count(*) from public.requerimientos")
    async with como_app.transaction():
        await como_app.execute("set local role authenticated")
        # sin usuario fijado, la RLS no deja ver nada (auth.uid() es nulo)
        assert await como_app.fetchval("select count(*) from public.requerimientos") == 0
        assert await como_app.fetchval("select public.current_rol()") is None


# --- V-03: funciones ejecutables sin cambiar de rol (permiso por defecto de PUBLIC) ----------------------------
async def _ejecutables(conexion_admin: asyncpg.Connection[asyncpg.Record]) -> list[asyncpg.Record]:
    return await conexion_admin.fetch(
        "select p.oid::regprocedure::text as firma, p.proname, p.prosecdef,"
        " p.prorettype = 'trigger'::regtype as trigger"
        " from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'"
        " and has_function_privilege('ce_app', p.oid, 'execute') order by 1"
    )


# Funciones security definer de public que ce_app ejecuta SIN cambiar de rol. Desde el script 45 PUBLIC ya no ejecuta
# ninguna (solo authenticated las 6 que necesita: current_rol, current_dep, current_dep_name, org_oficial,
# escalar_requerimiento y verificar_cadena_auditoria). ce_app no hereda los permisos de authenticated (NOINHERIT), así
# que la lista queda vacía y el hallazgo V-03 (org_oficial sin exigir usuario) queda cerrado.
SECURITY_DEFINER_REVISADAS: dict[str, str] = {}
SEIS_DE_AUTHENTICATED = (
    "current_rol",
    "current_dep",
    "current_dep_name",
    "org_oficial",
    "escalar_requerimiento",
    "verificar_cadena_auditoria",
)
SIN_SECURITY_DEFINER_NI_DISPARADOR = {
    "audit_hash",
    "org_key",
    "pm_interno",
    "pm_misma_operacion",
    "pm_resolucion_de",
}


async def test_la_lista_de_funciones_ejecutables_por_ce_app_es_la_revisada(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    filas = await _ejecutables(conexion_admin)
    definer = {f["proname"] for f in filas if f["prosecdef"] and not f["trigger"]}
    puras = {f["proname"] for f in filas if not f["prosecdef"] and not f["trigger"]}
    assert definer == set(SECURITY_DEFINER_REVISADAS), "función security definer nueva: revisar V-03"
    assert puras == SIN_SECURITY_DEFINER_NI_DISPARADOR, "función nueva ejecutable por PUBLIC: revisar V-03"
    assert [f["firma"] for f in filas if f["trigger"]] == [], "el script 54 les quitó EXECUTE: revisar la función nueva"


async def test_sin_cambiar_de_rol_ce_app_no_ejecuta_ninguna_security_definer(
    como_app: asyncpg.Connection[asyncpg.Record], conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Script 45: sin ``set local role authenticated`` ce_app no ejecuta las 6 funciones (cierra V-03)."""
    nombre = await conexion_admin.fetchval("select nombre from public.dependencias order by id limit 1")
    llamadas = {
        "current_rol": ("select public.current_rol()", ()),
        "current_dep": ("select public.current_dep()", ()),
        "current_dep_name": ("select public.current_dep_name()", ()),
        "org_oficial": ("select public.org_oficial($1)", (nombre,)),
        "escalar_requerimiento": ("select public.escalar_requerimiento(gen_random_uuid())", ()),
        "verificar_cadena_auditoria": ("select * from public.verificar_cadena_auditoria()", ()),
    }
    assert set(llamadas) == set(SEIS_DE_AUTHENTICATED)
    for funcion, (sql, args) in llamadas.items():
        with pytest.raises(asyncpg.InsufficientPrivilegeError, match=f"permission denied for function {funcion}"):
            await como_app.fetch(sql, *args)


async def test_como_authenticated_las_seis_siguen_funcionando_sin_usuario(
    como_app: asyncpg.Connection[asyncpg.Record], conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Tras ``set local role authenticated`` (lo que hace core/contexto_bd.py) las 6 se ejecutan y, sin usuario, niegan
    o devuelven nulo como antes del script 45."""
    nombre = await conexion_admin.fetchval("select nombre from public.dependencias order by id limit 1")
    async with como_app.transaction():
        await como_app.execute("set local role authenticated")
        assert await como_app.fetchval("select public.current_rol()") is None
        assert await como_app.fetchval("select public.current_dep()") is None
        assert await como_app.fetchval("select public.current_dep_name()") is None
        assert await como_app.fetchval("select public.org_oficial($1)", nombre) == nombre
    with pytest.raises(asyncpg.RaiseError, match="Sin permiso"):
        async with como_app.transaction():
            await como_app.execute("set local role authenticated")
            await como_app.fetch("select * from public.verificar_cadena_auditoria()")
    with pytest.raises(asyncpg.RaiseError, match="Tu rol no puede escalar alertas"):
        async with como_app.transaction():
            await como_app.execute("set local role authenticated")
            await como_app.execute("select public.escalar_requerimiento(gen_random_uuid())")


async def test_las_funciones_de_disparador_no_se_pueden_llamar_a_mano(
    como_app: asyncpg.Connection[asyncpg.Record], conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Script 54: ni ce_app ni authenticated tienen EXECUTE sobre ninguna función de disparador de public."""
    funciones = await conexion_admin.fetch(
        "select proname from pg_proc where pronamespace = 'public'::regnamespace and prorettype = 'trigger'::regtype"
    )
    assert len(funciones) >= 11
    for f in funciones:
        llamada = f"select public.{f['proname']}()"  # nombres que salen del catálogo
        with pytest.raises(asyncpg.InsufficientPrivilegeError, match="permission denied for function"):
            await como_app.execute(llamada)
        with pytest.raises(asyncpg.InsufficientPrivilegeError, match="permission denied for function"):
            async with como_app.transaction():
                await como_app.execute("set local role authenticated")
                await como_app.execute(llamada)


async def test_ce_app_como_authenticated_no_vacia_tablas(
    como_app: asyncpg.Connection[asyncpg.Record], conexion_admin: asyncpg.Connection[asyncpg.Record]
) -> None:
    """Script 54: TRUNCATE no pasa por la RLS ni por la auditoría; ninguna tabla de public lo permite."""
    tablas = await conexion_admin.fetch(
        "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1"
    )
    assert len(tablas) >= 27
    for t in tablas:
        with pytest.raises(asyncpg.InsufficientPrivilegeError, match="permission denied for table"):
            async with como_app.transaction():
                await como_app.execute("set local role authenticated")
                await como_app.execute(f'truncate public."{t["relname"]}" cascade')  # nombres que salen del catálogo


# --- los dos caminos de «cambiarse sin heredar» y la protección del script --------------------------------------
async def test_camino_para_postgresql_15_o_anterior_tambien_deja_sin_herencia(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """La pertenencia a secas (sin opciones por concesión) NO hereda gracias al atributo NOINHERIT del rol."""
    await conexion_admin.execute("revoke authenticated from ce_app")
    try:
        await conexion_admin.execute("grant authenticated to ce_app")  # lo que ejecuta el script en PostgreSQL <= 15
        assert not await conexion_admin.fetchval("select pg_has_role('ce_app', 'authenticated', 'usage')")
        assert await conexion_admin.fetchval("select pg_has_role('ce_app', 'authenticated', 'member')")
    finally:
        await conexion_admin.execute(SCRIPT_37)
    assert all((await _verificacion(conexion_admin)).values())


async def test_reejecutar_corrige_una_pertenencia_con_herencia(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    version = int(await conexion_admin.fetchval("show server_version_num"))
    if version < 160000:
        pytest.skip("Las opciones por concesión (WITH INHERIT) existen desde PostgreSQL 16.")
    await conexion_admin.execute("grant authenticated to ce_app with inherit true")
    assert await conexion_admin.fetchval("select pg_has_role('ce_app', 'authenticated', 'usage')")
    await conexion_admin.execute(SCRIPT_37)
    assert not await conexion_admin.fetchval("select pg_has_role('ce_app', 'authenticated', 'usage')")
    assert all((await _verificacion(conexion_admin)).values())


async def test_el_script_se_detiene_si_el_rol_trae_privilegios_de_mas(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    await conexion_admin.execute("alter role ce_app bypassrls")
    try:
        with pytest.raises(asyncpg.RaiseError, match="privilegios de más"):
            await conexion_admin.execute(SCRIPT_37)
    finally:
        await conexion_admin.execute("rollback")  # el script abrió su transacción y falló a propósito
        await conexion_admin.execute("alter role ce_app nobypassrls")
    assert all((await _verificacion(conexion_admin)).values())


async def test_el_script_se_detiene_si_el_rol_es_miembro_de_otro_rol(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    await conexion_admin.execute("create role ce_prueba_extra nologin")
    try:
        await conexion_admin.execute("grant ce_prueba_extra to ce_app")
        with pytest.raises(asyncpg.RaiseError, match="miembro de otros roles"):
            await conexion_admin.execute(SCRIPT_37)
    finally:
        await conexion_admin.execute("rollback")
        await conexion_admin.execute("drop role ce_prueba_extra")
    assert all((await _verificacion(conexion_admin)).values())


async def test_el_script_se_detiene_si_el_rol_tiene_admin_option_y_la_verificacion_lo_marca(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Hallazgo del validador (2-dic-2026): con ADMIN OPTION, ce_app podría quitar authenticated a otros roles."""
    await conexion_admin.execute("grant authenticated to ce_app with admin option")
    try:
        assert not (await _verificacion(conexion_admin))["solo_miembro_de_authenticated"]
        with pytest.raises(asyncpg.RaiseError, match="ADMIN OPTION"):
            await conexion_admin.execute(SCRIPT_37)
        await conexion_admin.execute("rollback")
        assert await conexion_admin.fetchval(
            "select admin_option from pg_auth_members where member = 'ce_app'::regrole"
        )  # no cambió nada
    finally:
        await conexion_admin.execute("revoke admin option for authenticated from ce_app")
    assert all((await _verificacion(conexion_admin)).values())


@pytest.mark.parametrize(
    ("rol", "ajuste", "columna", "esperado"),
    [
        ("ce_app", "search_path = pg_temp, public", "ce_app_sin_ajustes_propios", False),
        ("ce_app", "statement_timeout = '1s'", "ce_app_sin_ajustes_propios", False),
        ("authenticated", "search_path = pg_temp, public", "authenticated_sin_ajustes_peligrosos", False),
        ("authenticated", "role = 'postgres'", "authenticated_sin_ajustes_peligrosos", False),
        ("authenticated", "request.jwt.claim.sub = 'x'", "authenticated_sin_ajustes_peligrosos", False),
        # lo que Supabase puede traer: un tiempo máximo (por verificar) NO es peligroso
        ("authenticated", "statement_timeout = '8s'", "authenticated_sin_ajustes_peligrosos", True),
        # ronda 4: los nombres de ajustes no distinguen mayúsculas, pero pg_db_role_setting guarda el texto tal cual
        ("authenticated", "\"Statement_Timeout\" = '8s'", "authenticated_sin_ajustes_peligrosos", True),
        ("authenticated", "\"PM.interno\" = '1'", "authenticated_sin_ajustes_peligrosos", False),
        ("authenticated", "\"Search_Path\" = 'pg_temp, public'", "authenticated_sin_ajustes_peligrosos", False),
        ("authenticated", "\"ROLE\" = 'postgres'", "authenticated_sin_ajustes_peligrosos", False),
        # 7-dic-2026: la marca req.interno del script 39 (39:208) tampoco puede quedar fija
        ("authenticated", "req.interno = '1'", "authenticated_sin_ajustes_peligrosos", False),
        ("ce_app", "req.interno = '1'", "ce_app_sin_ajustes_propios", False),
    ],
    ids=[
        "ce_app_search_path",
        "ce_app_statement_timeout",
        "authenticated_search_path",
        "authenticated_role",
        "authenticated_request_jwt",
        "authenticated_statement_timeout_se_acepta",
        "authenticated_Statement_Timeout_con_mayusculas_se_acepta",
        "authenticated_PM_interno_con_mayusculas",
        "authenticated_Search_Path_con_mayusculas",
        "authenticated_ROLE_con_mayusculas",
        "authenticated_req_interno",
        "ce_app_req_interno",
    ],
)
async def test_la_verificacion_detecta_ajustes_persistentes_de_rol(
    conexion_admin: asyncpg.Connection[asyncpg.Record], rol: str, ajuste: str, columna: str, esperado: bool
) -> None:
    """Hallazgo del 2.º validador: ``alter role authenticated set search_path = pg_temp`` valdría para todos.

    Se prueba con ``alter role ... in database <esta base>`` para no tocar el rol de otras bases del servidor de prueba.
    """
    base_actual = await conexion_admin.fetchval("select current_database()")
    alcance = f'alter role {rol} in database "{base_actual}"'
    try:
        await conexion_admin.execute(f"{alcance} set {ajuste}")
        assert (await _verificacion(conexion_admin))[columna] is esperado
    finally:
        await conexion_admin.execute(f"{alcance} reset all")
    assert all((await _verificacion(conexion_admin)).values())  # y limpia, vuelve a true


@pytest.mark.parametrize(
    ("ajuste", "esperado"),
    [
        ("search_path = pg_temp, public", False),
        ("role = 'postgres'", False),
        ("session_authorization = 'postgres'", False),
        ("request.jwt.claim.sub = 'x'", False),
        ("pm.interno = '1'", False),
        ("statement_timeout = '8s'", True),
        ("app.settings.algo = 'x'", True),
        # ronda 5 (O-6): la zona horaria y el formato de fechas cambian cómo se leen y escriben las fechas
        ("timezone = 'America/Bogota'", False),
        ("timezone = 'UTC'", False),
        ("datestyle = 'SQL, DMY'", False),
        ("intervalstyle = 'sql_standard'", True),
        ("\"TimeZone\" = 'UTC'", False),
        ("\"DATESTYLE\" = 'ISO, MDY'", False),
        # ronda 4: con mayúsculas (el validador mostró que `"PM.interno"` se guardaba como PM.interno=1 y salía true)
        ("\"PM.interno\" = '1'", False),
        ("\"Pm.Interno\" = '1'", False),
        ("\"REQUEST.jwt.claim.sub\" = 'x'", False),
        ("\"Request.JWT.claims\" = '{}'", False),
        ("\"Search_Path\" = 'pg_temp, public'", False),
        ("\"ROLE\" = 'postgres'", False),
        ("\"Session_Authorization\" = 'postgres'", False),
        ("\"Statement_Timeout\" = '8s'", True),
        ("\"App.Settings.Algo\" = 'x'", True),
        # 7-dic-2026 (DISENO_BACKEND, «Pendiente req.%»): la marca de requerimientos del script 39
        ("req.interno = '1'", False),
        ("\"REQ.Interno\" = '1'", False),
        ("\"Req.cualquier\" = 'x'", False),
        ("requisito.algo = 'x'", True),  # no empieza por «req.»
    ],
)
async def test_la_verificacion_detecta_ajustes_para_todos_los_roles(
    conexion_admin: asyncpg.Connection[asyncpg.Record], ajuste: str, esperado: bool
) -> None:
    """Ronda 3: ``alter role all in database ... set`` (setrole = 0) vale para ce_app y authenticated
    sin fila propia."""
    base_actual = await conexion_admin.fetchval("select current_database()")
    alcance = f'alter role all in database "{base_actual}"'
    try:
        await conexion_admin.execute(f"{alcance} set {ajuste}")
        assert (await _verificacion(conexion_admin))["sin_ajustes_peligrosos_para_todos_los_roles"] is esperado
    finally:
        await conexion_admin.execute(f"{alcance} reset all")
    assert all((await _verificacion(conexion_admin)).values())


async def test_la_verificacion_detecta_create_en_otros_esquemas_y_la_consulta_lista_los_permisos_ajenos(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    _i = SCRIPT_37.index("select n.nspname::text as esquema")
    consulta_info = SCRIPT_37[_i : SCRIPT_37.index(";\n", _i)]
    await conexion_admin.execute("create schema extra_ajeno")
    try:
        assert (await _verificacion(conexion_admin))["sin_crear_en_otros_esquemas"] is True
        await conexion_admin.execute("grant create on schema extra_ajeno to public")
        assert (await _verificacion(conexion_admin))["sin_crear_en_otros_esquemas"] is False
        await conexion_admin.execute("revoke create on schema extra_ajeno from public")
        assert [dict(r) for r in await conexion_admin.fetch(consulta_info)] == []
        await conexion_admin.execute("create table extra_ajeno.t (a int); grant select on extra_ajeno.t to public")
        assert [dict(r) for r in await conexion_admin.fetch(consulta_info)] == [
            {"esquema": "extra_ajeno", "objeto": "t", "tipo": "r"}
        ]
    finally:
        await conexion_admin.execute("drop schema extra_ajeno cascade")
    assert all((await _verificacion(conexion_admin)).values())


# --- 7-dic-2026: listo para control-entes-prueba (B-40) --------------------------------------------------------
LECTURA_PREVIA_37 = (RAIZ_REPOSITORIO / "supabase" / "consultas" / "lectura_previa_37.sql").read_text(encoding="utf-8")
DESHACER_37 = (RAIZ_REPOSITORIO / "supabase" / "consultas" / "deshacer_37.sql").read_text(encoding="utf-8")


def _tramo(texto: str, desde: str, hasta: str) -> str:
    i = texto.index(desde)
    return texto[i : texto.index(hasta, i)]


def test_ningun_archivo_del_37_contiene_la_palabra_que_rechaza_el_conector() -> None:
    """El conector de Supabase rechaza toda orden que contenga esa palabra (CLAUDE.md, regla 6 de Supabase)."""
    for texto in (SCRIPT_37, LECTURA_PREVIA_37, DESHACER_37):
        assert not re.search("dr" + "op", texto, re.IGNORECASE)


@pytest.mark.parametrize(
    "firma", ["public.current_rol()", "public.org_oficial(text)", "public.verificar_cadena_auditoria()"]
)
async def test_la_verificacion_detecta_una_security_definer_devuelta_a_public(
    conexion_admin: asyncpg.Connection[asyncpg.Record], firma: str
) -> None:
    """Desde el 45 ninguna security definer es de PUBLIC; antes de este ajuste el 37 aceptaba seis por nombre."""
    await conexion_admin.execute(f"grant execute on function {firma} to public")  # firmas fijas de esta prueba
    try:
        assert (await _verificacion(conexion_admin))["funciones_ejecutables_conocidas"] is False
    finally:
        await conexion_admin.execute(f"revoke execute on function {firma} from public")
    assert all((await _verificacion(conexion_admin)).values())


async def test_sin_admin_option_sobre_authenticated_se_detiene_antes_de_cambiar_nada(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Paso 0: con CREATEROLE pero sin ADMIN OPTION sobre authenticated (PostgreSQL 16+), se detiene sin cambios."""
    if int(await conexion_admin.fetchval("show server_version_num")) < 160000:
        pytest.skip("La guarda del paso 0 aplica desde PostgreSQL 16.")
    await conexion_admin.execute("create role ce_prueba_sin_admin nologin createrole")
    await conexion_admin.execute("revoke authenticated from ce_app")
    try:
        await conexion_admin.execute("set role ce_prueba_sin_admin")
        with pytest.raises(asyncpg.RaiseError, match="no tiene ADMIN OPTION sobre authenticated"):
            await conexion_admin.execute(SCRIPT_37)
        await conexion_admin.execute("rollback")
        await conexion_admin.execute("reset role")
        assert not await conexion_admin.fetchval("select pg_has_role('ce_app', 'authenticated', 'member')")
    finally:
        # Validación del 7-dic-2026: si la prueba falla a mitad (p. ej. con una mutación), la transacción queda
        # abortada; sin este rollback el «reset role» fallaba y el rol (que es de TODO el servidor) quedaba suelto y
        # rompía la siguiente corrida.
        await conexion_admin.execute("rollback")
        await conexion_admin.execute("reset role")
        await conexion_admin.execute(SCRIPT_37)
        await conexion_admin.execute("drop role if exists ce_prueba_sin_admin")
    assert all((await _verificacion(conexion_admin)).values())


async def test_la_lectura_previa_no_cambia_nada_y_muestra_lo_esperado(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    antes = await conexion_admin.fetchval("select count(*) from pg_auth_members")
    await conexion_admin.execute(LECTURA_PREVIA_37)
    assert await conexion_admin.fetchval("select count(*) from pg_auth_members") == antes
    quien = await conexion_admin.fetchrow(_tramo(LECTURA_PREVIA_37, "-- (2)", "-- (3)"))
    assert quien is not None
    assert quien["puede_dar_authenticated"] is True
    rol = await conexion_admin.fetchrow(_tramo(LECTURA_PREVIA_37, "-- (3)", "-- (4)"))
    assert rol is not None
    assert rol["ce_app_duenio_de_objetos"] == 0
    pertenencias = await conexion_admin.fetch(_tramo(LECTURA_PREVIA_37, "-- (4)", "-- (5)"))
    assert [(p["miembro_de"], p["admin_option"], p["inherit_option"], p["set_option"]) for p in pertenencias] == [
        ("authenticated", False, False, True)
    ]
    assert await conexion_admin.fetch(_tramo(LECTURA_PREVIA_37, "-- (6)", "-- (7)")) == []


async def test_la_reversa_deja_a_ce_app_inerte_y_el_37_lo_devuelve(
    conexion_admin: asyncpg.Connection[asyncpg.Record], base: BaseDePrueba
) -> None:
    clave = unquote(urlsplit(base.url_app).password or "")
    assert clave
    try:
        for _ in range(2):  # se puede repetir
            await conexion_admin.execute(DESHACER_37)
        fila = await conexion_admin.fetchrow(_tramo(DESHACER_37, "-- Verificación", ";"))
        assert fila is not None
        assert all(fila.values()), dict(fila)
        with pytest.raises(asyncpg.PostgresError):  # NOLOGIN y sin contraseña: no entra
            await asyncpg.connect(base.url_app)
    finally:
        await conexion_admin.execute(SCRIPT_37)
        # el 37 no fija contraseña: se repone la aleatoria de la base de prueba (solo en memoria)
        await conexion_admin.execute(
            await conexion_admin.fetchval("select format('alter role ce_app password %L', $1::text)", clave)
        )
    assert all((await _verificacion(conexion_admin)).values())
    con = await asyncpg.connect(base.url_app)
    await con.close()


@pytest.mark.parametrize(
    ("preparar", "motivo"),
    [
        ("grant ce_val_extra to authenticated", "authenticated miembro de otro rol: ce_app llegaría a él"),
        ("grant ce_app to ce_val_extra", "otro rol puede cambiarse a ce_app y de ahí a authenticated"),
    ],
)
async def test_la_verificacion_exige_que_ce_app_solo_llegue_a_authenticated(
    conexion_admin: asyncpg.Connection[asyncpg.Record], base: BaseDePrueba, preparar: str, motivo: str
) -> None:
    """Validación del 7-dic-2026: SET ROLE sigue la cadena de pertenencias (columna solo_llega_a_authenticated)."""
    await conexion_admin.execute("create role ce_val_extra nologin")
    try:
        await conexion_admin.execute(preparar)  # sentencias fijas de esta prueba
        assert (await _verificacion(conexion_admin))["solo_llega_a_authenticated"] is False, motivo
        if preparar.startswith("grant ce_val_extra"):
            con = await asyncpg.connect(base.url_app)  # el riesgo es real: ce_app llega al rol de más
            try:
                async with con.transaction():
                    await con.execute("set local role ce_val_extra")
                    assert await con.fetchval("select current_user") == "ce_val_extra"
            finally:
                await con.close()
    finally:
        await conexion_admin.execute("drop role if exists ce_val_extra")
    assert all((await _verificacion(conexion_admin)).values())


async def test_admin_sin_set_ni_herencia_sobre_ce_app_se_acepta(
    conexion_admin: asyncpg.Connection[asyncpg.Record],
) -> None:
    """Lo que deja CREATE ROLE en PostgreSQL 16+ a quien crea el rol sin ser superusuario: ADMIN sin SET ni herencia."""
    if int(await conexion_admin.fetchval("show server_version_num")) < 160000:
        pytest.skip("Las opciones por concesión existen desde PostgreSQL 16.")
    await conexion_admin.execute("create role ce_val_extra nologin")
    try:
        await conexion_admin.execute("grant ce_app to ce_val_extra with admin true, set false, inherit false")
        assert (await _verificacion(conexion_admin))["solo_llega_a_authenticated"] is True
    finally:
        await conexion_admin.execute("drop role if exists ce_val_extra")
