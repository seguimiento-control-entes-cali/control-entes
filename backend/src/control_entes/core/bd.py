"""Pool de conexiones a PostgreSQL con el rol ``ce_app`` (B-22; DISENO_BACKEND §4.2 y §8).

Librería: ``asyncpg`` (versión exacta en ``uv.lock``; elegida porque el diseño pide SQL explícito, es asíncrona y
funciona en Windows, donde ``psycopg`` asíncrono no admite el bucle de eventos por defecto).

Lo que hace el pool, y por qué:

* ``statement_cache_size=0``: sin sentencias preparadas con nombre, requisito del pooler de Supabase en modo
  transacción (DISENO §4.2; el comportamiento del pooler real está por verificar en B-43).
* ``init``: al abrir cada conexión comprueba que es el rol esperado (por defecto ``ce_app``) y que NO es superusuario
  ni tiene ``BYPASSRLS``. Si por error se configurara la cadena de conexión de ``postgres`` o de ``service_role``, el
  backend no arranca (V-01: el rol de conexión no puede saltarse la RLS).
* ``reset`` (al devolver la conexión al pool), en tres pasos: (1) verifica que no quedó rol, claims ni marcas de ningún
  usuario (V-02) y la registra si quedaron; (2) ``DISCARD ALL``, que borra TODO el estado de la sesión: variables,
  tablas, funciones, tipos y dominios temporales, sentencias preparadas, cursores (también ``WITH HOLD``), ``LISTEN`` y
  candados de aviso (hallazgo del 2.º validador: el reinicio estándar de asyncpg dejaba funciones y tipos temporales que
  veía el usuario siguiente); (3) comprueba que no quedó ni el esquema temporal (``pg_my_temp_schema() <> 0``): si algún
  usuario creó objetos temporales, la conexión se descarta aunque ya esté limpia. Cualquier fallo termina la conexión
  (asyncpg la cierra) y el pool abre otra; la verificación va ANTES del reinicio para que este no tape el error.
  ``DISCARD ALL`` es compatible con ``statement_cache_size=0`` (abajo): sin caché, asyncpg no mantiene sentencias
  preparadas con nombre que el comando pudiera invalidar. Con el pooler de Supabase en modo transacción, por verificar.

Quién fija el usuario: SOLO ``core/contexto_bd.py``. Este archivo no toca claims ni roles.
"""

from __future__ import annotations

import logging
from typing import Final

import asyncpg

from control_entes.core.contexto_bd import (
    ConexionBd,
    ErrorContextoBd,
    verificar_estado_limpio,
    verificar_tras_reinicio,
)
from control_entes.core.registro import registrar

ROL_DE_CONEXION: Final = "ce_app"
NOMBRE_DE_APLICACION: Final = "control-entes-backend"
# Borra todo el estado de la sesión (variables, objetos temporales, preparadas, cursores, LISTEN, candados de aviso).
_SQL_REINICIO: Final = "discard all"

_SQL_QUIEN_SOY: Final = (
    "select current_user::text as usuario, session_user::text as sesion,"
    " coalesce((select r.rolsuper or r.rolbypassrls from pg_roles r"
    " where r.rolname = current_user), true) as privilegiado"
)


class ConexionNoPermitida(ErrorContextoBd):
    """La cadena de conexión no es del rol esperado, o ese rol es superusuario o tiene BYPASSRLS."""


async def _inicializar(conexion: asyncpg.Connection[asyncpg.Record], rol_de_conexion: str) -> None:
    fila = await conexion.fetchrow(_SQL_QUIEN_SOY)
    if fila is None or fila["usuario"] != rol_de_conexion or fila["sesion"] != rol_de_conexion:
        raise ConexionNoPermitida(f"El backend debe conectarse como {rol_de_conexion}, no con otro rol.")
    if fila["privilegiado"]:
        raise ConexionNoPermitida(f"El rol {rol_de_conexion} no puede ser superusuario ni tener BYPASSRLS.")


async def reiniciar_conexion(conexion: ConexionBd) -> None:
    """Borra el estado de la sesión con ``DISCARD ALL`` (no puede correr dentro de una transacción)."""
    await conexion.execute(_SQL_REINICIO)


async def _al_devolver(conexion: asyncpg.Connection[asyncpg.Record], rol_de_conexion: str) -> None:
    await verificar_estado_limpio(conexion, rol_de_conexion)
    await reiniciar_conexion(conexion)
    await verificar_tras_reinicio(conexion, rol_de_conexion)


async def crear_pool(
    dsn: str,
    *,
    rol_de_conexion: str = ROL_DE_CONEXION,
    min_size: int = 1,
    max_size: int = 10,
    segundos_de_inactividad: float = 300.0,
) -> asyncpg.Pool[asyncpg.Record]:
    """Abre el pool. Orientativo del diseño (§8): unas 2 copias × 5-10 conexiones; se mide en la prueba de carga."""

    async def inicializar(conexion: asyncpg.Connection[asyncpg.Record]) -> None:
        await _inicializar(conexion, rol_de_conexion)

    async def al_devolver(conexion: asyncpg.Connection[asyncpg.Record]) -> None:
        await _al_devolver(conexion, rol_de_conexion)

    registrar(logging.INFO, "bd_pool_abriendo", min=min_size, max=max_size)
    pool = await asyncpg.create_pool(
        dsn,
        min_size=min_size,
        max_size=max_size,
        max_inactive_connection_lifetime=segundos_de_inactividad,
        statement_cache_size=0,
        server_settings={"application_name": NOMBRE_DE_APLICACION},
        init=inicializar,
        reset=al_devolver,
    )
    if pool is None:  # pragma: no cover - create_pool solo devuelve None si se pide un pool sin abrir
        raise ConexionNoPermitida("No se pudo abrir el pool de conexiones.")
    return pool
