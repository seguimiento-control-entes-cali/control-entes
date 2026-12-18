"""Parte 2 de B-44: base PostgreSQL DESECHABLE con el instalador del repositorio, volumen ficticio y cuentas ficticias.

Igual que la batería de integración (``tests/integracion/preparar_bd.py``): base con nombre aleatorio, esquemas de
Supabase simulados, ``supabase/00_instalar_todo.sql``, contraseña ALEATORIA de ``ce_app`` solo en memoria. Además:

* ``tests/carga/sql/volumen_ficticio.sql`` con el factor pedido (×1, ×10 o ×100; P28), seguido de ``analyze`` (las
  estadísticas que el autovacuum mantiene en una base viva);
* cuentas ficticias: en cada dependencia un secretario y dos enlaces; además 2 administradores, 2 alcaldes y 3 de
  Control Interno (los de alcalde y Control Interno con factor de dos pasos verificado, como en producción);
* ``authenticated`` recibe select/insert/update/delete sobre ``storage.objects`` (lo que Supabase da por defecto;
  ``tests/rls.test.mjs:353-354``), para que el doble de Storage no tenga que concederlos en cada subida.

Nada toca Supabase: el servidor debe ser local (``tests/carga/guardas.py``).
"""

from __future__ import annotations

import contextlib
import secrets
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Final

import asyncpg

from tests.integracion.preparar_bd import INSTALADOR, SUPABASE_SIMULADO, url_para, verificar_cadena_como_admin

VOLUMEN_SQL: Final = Path(__file__).with_name("sql") / "volumen_ficticio.sql"
FACTORES: Final = (1, 10, 100)
_CUENTAS_CENTRALES: Final = (("admin", 2, False), ("alcalde", 2, True), ("control_interno", 3, True))
_CONTEOS_SQL: Final = """
select (select count(*) from public.requerimientos) as requerimientos,
       (select count(*) from public.historico_requerimientos) as historico,
       (select count(*) from public.pm_planes) as planes, (select count(*) from public.pm_hallazgos) as hallazgos,
       (select count(*) from public.pm_acciones) as acciones, (select count(*) from public.pm_avances) as avances,
       (select count(*) from public.notificaciones) as notificaciones,
       (select count(*) from public.directorio) as directorio, (select count(*) from public.audit_log) as auditoria,
       (select count(*) from public.profiles where activo) as perfiles_activos
"""


@dataclass(frozen=True, slots=True)
class CuentaCarga:
    id: str
    rol: str
    dependencia_id: int | None


@dataclass(slots=True)
class BaseDeCarga:
    nombre: str
    url_servidor: str
    url_admin: str
    url_app: str = field(repr=False)  # lleva la contraseña aleatoria de ce_app
    factor: int
    cuentas: list[CuentaCarga]
    ce_app_preexistente: bool
    conteos: dict[str, int] = field(default_factory=dict)
    segundos_preparacion: float = 0.0


async def _crear_cuentas(con: asyncpg.Connection[asyncpg.Record]) -> list[CuentaCarga]:
    deps = [int(f["id"]) for f in await con.fetch("select id from public.dependencias order by id")]
    plan: list[tuple[str, int | None, bool]] = []
    for d in deps:
        plan += [("secretario", d, False), ("enlace", d, False), ("enlace", d, False)]
    for rol_central, cuantas, con_factor in _CUENTAS_CENTRALES:
        plan += [(rol_central, deps[0] if rol_central == "admin" else None, con_factor)] * cuantas
    cuentas: list[CuentaCarga] = []
    for n, (rol, dep, factor) in enumerate(plan):
        uid = str(uuid.uuid4())
        await con.execute("insert into auth.users (id, email) values ($1::uuid, $2)", uid, f"carga.{n}@ficticio.test")
        await con.execute(
            "update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1::uuid", uid, rol, dep
        )
        if factor:
            await con.execute("insert into auth.mfa_factors (user_id, status) values ($1::uuid, 'verified')", uid)
        cuentas.append(CuentaCarga(uid, rol, dep))
    return cuentas


async def contar(url_admin: str) -> dict[str, int]:
    con = await asyncpg.connect(url_admin)
    try:
        fila = await con.fetchrow(_CONTEOS_SQL)
    finally:
        await con.close()
    assert fila is not None
    return {k: int(v) for k, v in dict(fila).items()}


async def crear_base_de_carga(url_servidor: str, factor: int) -> BaseDeCarga:
    if factor not in FACTORES:
        raise ValueError(f"El factor debe ser uno de {FACTORES}.")
    inicio = time.perf_counter()
    nombre = "ce_carga_" + secrets.token_hex(6)
    servidor = await asyncpg.connect(url_servidor)
    try:
        preexistente = bool(await servidor.fetchval("select exists (select 1 from pg_roles where rolname = 'ce_app')"))
        await servidor.execute(f'create database "{nombre}"')  # nombre generado aquí, sin entrada externa
    finally:
        await servidor.close()
    url_admin = url_para(url_servidor, nombre)
    con = await asyncpg.connect(url_admin, timeout=60)
    try:
        await con.execute(SUPABASE_SIMULADO.read_text(encoding="utf-8"))
        await con.execute(INSTALADOR.read_text(encoding="utf-8"))
        await con.execute("select set_config('ce_carga.factor', $1, false)", str(factor))
        await con.execute(VOLUMEN_SQL.read_text(encoding="utf-8"))
        # Estadísticas del planificador, como las deja el autovacuum en una base viva (producción): sin ellas, justo
        # después de la carga masiva, PostgreSQL estima mal las filas y elige planes que la base real no usaría
        # (rendimiento ×100, docs/backend/RENDIMIENTO_X100.md).
        await con.execute("analyze")
        cuentas = await _crear_cuentas(con)
        await con.execute("grant select, insert, update, delete on storage.objects to authenticated")
        clave = secrets.token_urlsafe(24)  # aleatoria, solo en memoria
        sentencia = await con.fetchval("select format('alter role ce_app password %L', $1::text)", clave)
        await con.execute(sentencia)
    finally:
        await con.close()
    base = BaseDeCarga(
        nombre=nombre,
        url_servidor=url_servidor,
        url_admin=url_admin,
        url_app=url_para(url_servidor, nombre, "ce_app", clave),
        factor=factor,
        cuentas=cuentas,
        ce_app_preexistente=preexistente,
    )
    base.conteos = await contar(url_admin)
    base.segundos_preparacion = round(time.perf_counter() - inicio, 1)
    return base


async def verificar_cadena(base: BaseDeCarga) -> dict[str, Any]:
    """``verificar_cadena_auditoria()`` como un administrador ficticio, con su tiempo (P25)."""
    admin = next(c for c in base.cuentas if c.rol == "admin")
    con = await asyncpg.connect(base.url_admin)
    try:
        inicio = time.perf_counter()
        resultado = await verificar_cadena_como_admin(con, admin.id)
        resultado["segundos"] = round(time.perf_counter() - inicio, 3)
    finally:
        await con.close()
    return resultado


async def borrar_base_de_carga(base: BaseDeCarga) -> None:
    servidor = await asyncpg.connect(base.url_servidor)
    try:
        await servidor.execute(f'drop database if exists "{base.nombre}" with (force)')
        if base.ce_app_preexistente:
            await servidor.execute("alter role ce_app password null")
        else:
            with contextlib.suppress(asyncpg.PostgresError):
                await servidor.execute("drop role if exists ce_app")
    finally:
        await servidor.close()
