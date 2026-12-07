"""B-21: base PostgreSQL de PRUEBA con los scripts del repositorio, esquemas de Supabase simulados y datos ficticios.

Qué hace ``crear_base_de_prueba``:
1. crea una base temporal con nombre único (``ce_prueba_<aleatorio>``) en el servidor indicado por
   ``CE_PG_ADMIN_URL`` (un usuario con permiso de crear bases y roles; en el equipo, PostgreSQL 17 portátil);
2. instala los esquemas mínimos de Supabase simulados (``supabase_simulado.sql``, igual que ``tests/ayuda-pglite.mjs``);
3. instala ``supabase/00_instalar_todo.sql`` (que ya incluye el 36 y el 37);
4. crea una cuenta ficticia por rol y datos ficticios (los mismos de ``tests/rls.test.mjs``, más factores de dos pasos);
5. fija una contraseña ALEATORIA al rol ``ce_app`` (solo en memoria; no se escribe en ningún lado).

``borrar_base_de_prueba`` la elimina. Nada de esto toca Supabase ni datos reales.
"""

from __future__ import annotations

import asyncio
import contextlib
import secrets
from collections.abc import Awaitable
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlsplit, urlunsplit

import asyncpg

RAIZ_REPOSITORIO = Path(__file__).resolve().parents[3]
INSTALADOR = RAIZ_REPOSITORIO / "supabase" / "00_instalar_todo.sql"
SUPABASE_SIMULADO = Path(__file__).with_name("supabase_simulado.sql")


def ejecutar[T](corrutina: Awaitable[T]) -> T:
    """Corre una corrutina desde un fixture síncrono."""
    return asyncio.run(_envolver(corrutina))


async def _envolver[T](corrutina: Awaitable[T]) -> T:
    return await corrutina


# (clave) -> (id, rol, dependencia 'A'|'B'|None, activo, factor de dos pasos verificado)
CUENTAS_FICTICIAS: dict[str, tuple[str, str, str | None, bool, bool]] = {
    "admin": ("00000000-0000-4000-8000-0000000000a1", "admin", "A", True, False),
    "alcalde": ("00000000-0000-4000-8000-0000000000a2", "alcalde", None, True, True),
    "ci": ("00000000-0000-4000-8000-0000000000a3", "control_interno", None, True, True),
    "secA": ("00000000-0000-4000-8000-0000000000a4", "secretario", "A", True, False),
    "enlA": ("00000000-0000-4000-8000-0000000000a5", "enlace", "A", True, False),
    "secB": ("00000000-0000-4000-8000-0000000000a6", "secretario", "B", True, False),
    "inactivo": ("00000000-0000-4000-8000-0000000000a7", "secretario", "A", False, False),
}


@dataclass(frozen=True, slots=True)
class Cuenta:
    clave: str
    id: str
    rol: str
    dependencia_id: int | None
    activo: bool


@dataclass(frozen=True, slots=True)
class BaseDePrueba:
    nombre: str
    url_admin_servidor: str  # al servidor (base de mantenimiento)
    url_admin: str  # a la base de prueba, como administrador (solo para preparar y comprobar)
    url_app: str  # a la base de prueba, como ce_app (lo que usará el backend)
    cuentas: dict[str, Cuenta]
    rol_ce_app_preexistente: bool


def url_para(url_servidor: str, base: str, usuario: str | None = None, clave: str | None = None) -> str:
    """La misma URL del servidor pero con otra base y, si se pide, otro usuario y contraseña."""
    partes = urlsplit(url_servidor)
    host = partes.hostname or "localhost"
    if ":" in host:  # IPv6
        host = f"[{host}]"
    puerto = f":{partes.port}" if partes.port else ""
    if usuario is None:
        auth = partes.netloc.rsplit("@", 1)[0] + "@" if "@" in partes.netloc else ""
    else:
        auth = quote(usuario, safe="") + (":" + quote(clave, safe="") if clave else "") + "@"
    return urlunsplit((partes.scheme, f"{auth}{host}{puerto}", "/" + base, "", ""))


async def _datos_ficticios(con: asyncpg.Connection[asyncpg.Record], *, como_rls_mjs: bool = False) -> dict[str, Cuenta]:
    """Cuentas y datos ficticios. ``como_rls_mjs`` (B-27) deja la base IGUAL a la de ``tests/rls.test.mjs:43-81``: sin
    factores de dos pasos (el 180 de ese archivo exige que Control Interno no tenga uno) y con ``directorio``,
    ``pm_avances`` y ``pm_avisos``."""
    deps = await con.fetch("select id from public.dependencias order by id limit 2")
    dep = {"A": int(deps[0]["id"]), "B": int(deps[1]["id"])}
    ente = int(await con.fetchval("select min(id) from public.entes"))
    cuentas: dict[str, Cuenta] = {}
    for clave, (uid, rol, letra, activo, factor_sesion) in CUENTAS_FICTICIAS.items():
        factor = factor_sesion and not como_rls_mjs
        await con.execute(
            "insert into auth.users (id, email) values ($1::uuid, $2)", uid, f"{clave.lower()}.ficticio@ficticio.test"
        )
        dep_id = dep[letra] if letra else None
        await con.execute(
            "update public.profiles set rol = $2, dependencia_id = $3, activo = $4 where id = $1::uuid",
            uid,
            rol,
            dep_id,
            activo,
        )
        if factor:
            await con.execute("insert into auth.mfa_factors (user_id, status) values ($1::uuid, 'verified')", uid)
        cuentas[clave] = Cuenta(clave, uid, rol, dep_id, activo)
    # Datos inventados en las dos dependencias (mismos de tests/rls.test.mjs). pm.interno apaga las guardas de planes
    # SOLO en esta conexión de preparación, que se cierra al terminar.
    await con.execute("select set_config('pm.interno', '1', false)")
    await con.execute(
        f"""
        insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
          ('2026EE00000101', 2026, {ente}, {dep["A"]}, 'PRUEBA · requerimiento de A', '2026-10-01', '2026-10-22'),
          ('2026EE00000102', 2026, {ente}, {dep["B"]}, 'PRUEBA · requerimiento de B', '2026-10-01', '2026-10-22');
        """
    )
    await con.execute(
        f"""
        insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad)
          select 2026, nombre, 'Ente ficticio', 'A tiempo' from public.dependencias where id in ({dep["A"]}, {dep["B"]});
        insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion) values
          ('00000000-0000-4000-8000-0000000000b1', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan', '2026-01-15');
        insert into public.pm_hallazgos (id, plan_id, numero, descripcion) values
          ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', '1', 'PRUEBA · hallazgo de A'),
          ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b1', '2', 'PRUEBA · hallazgo de B');
        insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin) values
          ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', {dep["A"]}, 'PRUEBA · acción de A', '2026-02-01', '2026-12-31'),
          ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c2', {dep["B"]}, 'PRUEBA · acción de B', '2026-02-01', '2026-12-31');
        """
    )
    if como_rls_mjs:
        await con.execute(
            f"""
            insert into public.directorio (organismo, cargo, nombre)
              select nombre, 'Secretario(a)', 'Persona inventada' from public.dependencias where id in ({dep["A"]}, {dep["B"]});
            insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion) values
              ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1', {dep["A"]}, '2026-06-30', 10, 'PRUEBA · avance de A'),
              ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b1', {dep["B"]}, '2026-06-30', 10, 'PRUEBA · avance de B');
            insert into public.pm_avisos (accion_id, tipo, fecha_fin, dependencia_id) values
              ('00000000-0000-4000-8000-0000000000d1', 'previo', '2026-12-31', {dep["A"]});
            """
        )
    await con.execute("select set_config('pm.interno', '', false)")
    if como_rls_mjs:
        # tests/rls.test.mjs:353-354 (sección 6): Supabase da a authenticated estos permisos sobre storage.objects y la
        # RLS decide qué filas; una plantilla de la dependencia A ya subida.
        await con.execute(
            f"""
            grant select, insert, update, delete on storage.objects to authenticated;
            insert into storage.objects (bucket_id, name) values ('plantillas', 'oficio/dep-{dep["A"]}.docx');
            """
        )
    return cuentas


async def verificar_cadena_como_admin(con: asyncpg.Connection[asyncpg.Record], id_admin: str) -> dict[str, Any]:
    """``verificar_cadena_auditoria()`` exige un rol efectivo; se simula al admin con aal2 en esta conexión de prueba."""
    await con.execute("select set_config('request.jwt.claim.sub', $1, false)", id_admin)
    await con.execute("""select set_config('request.jwt.claims', '{"aal":"aal2"}', false)""")
    fila = await con.fetchrow("select ok, total, primer_id_roto from public.verificar_cadena_auditoria()")
    assert fila is not None
    return dict(fila)


async def _crear(url_servidor: str) -> BaseDePrueba:
    nombre = "ce_prueba_" + secrets.token_hex(6)
    servidor = await asyncpg.connect(url_servidor)
    try:
        preexistente = bool(await servidor.fetchval("select exists (select 1 from pg_roles where rolname = 'ce_app')"))
        await servidor.execute(f'create database "{nombre}"')  # nombre generado aquí, sin entrada externa
    finally:
        await servidor.close()
    url_admin = url_para(url_servidor, nombre)
    con = await asyncpg.connect(url_admin)
    try:
        await con.execute(SUPABASE_SIMULADO.read_text(encoding="utf-8"))
        await con.execute(INSTALADOR.read_text(encoding="utf-8"))
        cuentas = await _datos_ficticios(con)
        clave = secrets.token_urlsafe(24)  # aleatoria, solo en memoria; el script 37 NO trae contraseña
        await con.execute("select 1")  # asegura que la conexión sigue sana antes de fijar la contraseña
        sentencia = await con.fetchval("select format('alter role ce_app password %L', $1::text)", clave)
        await con.execute(sentencia)
    finally:
        await con.close()
    return BaseDePrueba(
        nombre=nombre,
        url_admin_servidor=url_servidor,
        url_admin=url_admin,
        url_app=url_para(url_servidor, nombre, "ce_app", clave),
        cuentas=cuentas,
        rol_ce_app_preexistente=preexistente,
    )


def crear_base_de_prueba(url_servidor: str) -> BaseDePrueba:
    return ejecutar(_crear(url_servidor))


async def _borrar(base: BaseDePrueba) -> None:
    servidor = await asyncpg.connect(base.url_admin_servidor)
    try:
        await servidor.execute(f'drop database if exists "{base.nombre}" with (force)')
        if base.rol_ce_app_preexistente:
            await servidor.execute("alter role ce_app password null")
        else:
            with contextlib.suppress(asyncpg.PostgresError):  # otra base de prueba en marcha aún lo usa: se deja
                await servidor.execute("drop role if exists ce_app")
    finally:
        await servidor.close()


def borrar_base_de_prueba(base: BaseDePrueba) -> None:
    ejecutar(_borrar(base))


# ---- B-27: bases con los datos EXACTOS de tests/rls.test.mjs ------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class PlantillaRls:
    """Base preparada una sola vez como la de ``tests/rls.test.mjs`` y usada SOLO como molde: nadie se conecta a ella
    (``create database ... template`` exige que no tenga conexiones). Cada grupo de pruebas recibe una copia."""

    nombre: str
    url_admin_servidor: str
    clave_ce_app: str  # la de la base de sesión: ce_app es un rol del clúster y su contraseña es una sola
    cuentas: dict[str, Cuenta]
    dependencias: dict[str, int]  # 'A' y 'B'
    ente: int


@dataclass(frozen=True, slots=True)
class CopiaRls:
    nombre: str
    url_admin: str
    url_app: str


async def _crear_plantilla_rls(base_sesion: BaseDePrueba) -> PlantillaRls:
    clave = urlsplit(base_sesion.url_app).password
    if not clave:  # pragma: no cover - la base de sesión siempre fija una
        raise RuntimeError("La base de sesión no trae la contraseña de ce_app.")
    nombre = "ce_rls_" + secrets.token_hex(6)
    servidor = await asyncpg.connect(base_sesion.url_admin_servidor)
    try:
        await servidor.execute(f'create database "{nombre}"')  # nombre generado aquí, sin entrada externa
    finally:
        await servidor.close()
    con = await asyncpg.connect(url_para(base_sesion.url_admin_servidor, nombre))
    try:
        await con.execute(SUPABASE_SIMULADO.read_text(encoding="utf-8"))
        # El 37 (dentro del 00) vuelve a comprobar ce_app y no cambia su contraseña: la base de sesión sigue sirviendo.
        await con.execute(INSTALADOR.read_text(encoding="utf-8"))
        cuentas = await _datos_ficticios(con, como_rls_mjs=True)
        deps = await con.fetch("select id from public.dependencias order by id limit 2")
        ente = int(await con.fetchval("select min(id) from public.entes"))
    finally:
        await con.close()
    return PlantillaRls(
        nombre=nombre,
        url_admin_servidor=base_sesion.url_admin_servidor,
        clave_ce_app=clave,
        cuentas=cuentas,
        dependencias={"A": int(deps[0]["id"]), "B": int(deps[1]["id"])},
        ente=ente,
    )


def crear_plantilla_rls(base_sesion: BaseDePrueba) -> PlantillaRls:
    return ejecutar(_crear_plantilla_rls(base_sesion))


async def _copiar(plantilla: PlantillaRls) -> CopiaRls:
    nombre = "ce_rls_copia_" + secrets.token_hex(6)
    servidor = await asyncpg.connect(plantilla.url_admin_servidor)
    try:
        await servidor.execute(f'create database "{nombre}" template "{plantilla.nombre}"')  # nombres generados aquí
    finally:
        await servidor.close()
    return CopiaRls(
        nombre=nombre,
        url_admin=url_para(plantilla.url_admin_servidor, nombre),
        url_app=url_para(plantilla.url_admin_servidor, nombre, "ce_app", plantilla.clave_ce_app),
    )


def copiar_plantilla_rls(plantilla: PlantillaRls) -> CopiaRls:
    return ejecutar(_copiar(plantilla))


async def _borrar_base(url_servidor: str, nombre: str) -> None:
    """Borra una base de B-27. NO toca el rol ce_app (lo sigue usando la base de sesión)."""
    servidor = await asyncpg.connect(url_servidor)
    try:
        await servidor.execute(f'drop database if exists "{nombre}" with (force)')
    finally:
        await servidor.close()


def borrar_base_rls(url_servidor: str, nombre: str) -> None:
    ejecutar(_borrar_base(url_servidor, nombre))
