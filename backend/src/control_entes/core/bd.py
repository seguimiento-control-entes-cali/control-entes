"""Pool de conexiones a PostgreSQL con el rol ``ce_app`` (B-22; DISENO_BACKEND §4.2 y §8).

Librería: ``asyncpg`` (versión exacta en ``uv.lock``; elegida porque el diseño pide SQL explícito, es asíncrona y
funciona en Windows, donde ``psycopg`` asíncrono no admite el bucle de eventos por defecto).

Lo que hace el pool, y por qué:

* ``statement_cache_size=0``: sin sentencias preparadas con nombre, requisito del pooler de Supabase en modo
  transacción (DISENO §4.2; el comportamiento del pooler real está por verificar en B-43).
* ``init``: al abrir cada conexión comprueba que es el rol esperado (por defecto ``ce_app``) y que NO es superusuario
  ni tiene ``BYPASSRLS``. Si por error se configurara la cadena de conexión de ``postgres`` o de ``service_role``, el
  backend no arranca (V-01: el rol de conexión no puede saltarse la RLS).
* ``reset`` (al devolver la conexión al pool), en dos pasos: (1) verifica que no quedó rol, claims, marcas, sentencias
  preparadas ni el esquema temporal de ningún usuario (V-02; ``pg_my_temp_schema() <> 0``: si algún usuario creó objetos
  temporales, la conexión se descarta) y la registra si quedaron; (2) ``DISCARD ALL``, que borra TODO el estado de la
  sesión: variables, tablas, funciones, tipos y dominios temporales, sentencias preparadas, cursores (también
  ``WITH HOLD``), ``LISTEN`` y candados de aviso (hallazgo del 2.º validador: el reinicio estándar de asyncpg dejaba
  funciones y tipos temporales que veía el usuario siguiente). Cualquier fallo termina la conexión (asyncpg la cierra) y
  el pool abre otra; la verificación va ANTES del reinicio para que este no tape el error. RS-1 (8-dic-2026): ya no hay
  una tercera comprobación después de ``DISCARD ALL`` (lo único que veía que ``DISCARD ALL`` no limpia, el esquema
  temporal, se mira ahora en el paso 1; detalle en ``core/contexto_bd.py``, ``_SQL_ESTADO_LIMPIO``), y la petición ya no
  espera este ``reset``: ``core/contexto_bd.py`` devuelve la conexión en una tarea aparte (asyncpg la pone otra vez en
  la cola del pool solo cuando el ``reset`` terminó). ``DISCARD ALL`` es compatible con ``statement_cache_size=0``
  (abajo): sin caché, asyncpg no mantiene sentencias preparadas con nombre que el comando pudiera invalidar. Con el
  pooler de Supabase en modo transacción, por verificar (RS-2, B-43).

Quién fija el usuario: SOLO ``core/contexto_bd.py``. Este archivo no toca claims ni roles.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Final

import asyncpg
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from control_entes.core.contexto_bd import (
    BdNoDisponible,
    CandadoOcupado,
    ConexionBd,
    ErrorContextoBd,
    verificar_estado_limpio,
)
from control_entes.core.destino_bd import leer_destino
from control_entes.core.errores import Codigo, respuesta_problema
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
    await verificar_estado_limpio(conexion, rol_de_conexion)  # 2 viajes (consulta preparada)
    await reiniciar_conexion(conexion)  # 1 viaje (protocolo simple)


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

    # H-7: sin sslmode, asyncpg usa «prefer», que acepta seguir sin cifrar si el servidor lo pide
    destino = leer_destino(dsn)
    if destino.cifrado_desactivado:  # Config.desde_entorno ya lo rechaza; una cadena pasada a mano no pasa por ahí
        raise ConexionNoPermitida("La conexión a la base debe ir cifrada (sslmode=require).")
    exigir_cifrado = not destino.local and not destino.sslmode
    registrar(logging.INFO, "bd_pool_abriendo", min=min_size, max=max_size)
    pool = await asyncpg.create_pool(
        dsn,
        min_size=min_size,
        max_size=max_size,
        max_inactive_connection_lifetime=segundos_de_inactividad,
        statement_cache_size=0,
        ssl="require" if exigir_cifrado else None,
        server_settings={"application_name": NOMBRE_DE_APLICACION},
        init=inicializar,
        reset=al_devolver,
    )
    if pool is None:  # pragma: no cover - create_pool solo devuelve None si se pide un pool sin abrir
        raise ConexionNoPermitida("No se pudo abrir el pool de conexiones.")
    return pool


# --- Uso desde la API (B-24) ------------------------------------------------------------------------------------


async def _manejar_bd_no_disponible(request: Request, exc: Exception) -> JSONResponse:
    """Sin conexión libre (pool saturado) o sin base configurada. Falla ajena al usuario: 503 con ``red``, como el 503
    de autenticación (``core/permisos.py``), para que la app no cierre la sesión."""
    return respuesta_problema(
        request, 503, "La base de datos no está disponible; intente de nuevo.", Codigo.RED, {"Retry-After": "5"}
    )


async def _manejar_permiso_de_la_base(request: Request, exc: Exception) -> JSONResponse:
    """La base (RLS o permisos de ``authenticated``) negó la operación aunque la matriz del backend la dejó pasar. La
    base es la última defensa (DISENO_BACKEND §1, punto 2): 403 sin el texto de PostgreSQL."""
    registrar(logging.WARNING, "permiso_negado_por_la_base")
    return respuesta_problema(request, 403, "La base de datos no permite esta operación.", Codigo.SIN_PERMISO)


# Datos que escribió el usuario y PostgreSQL no puede guardar. El resto de la clase 22 (p. ej. dividir por cero) es un
# error del código: sigue siendo 500.
_DATOS_IMPOSIBLES: Final = (
    asyncpg.CharacterNotInRepertoireError,  # el carácter nulo (\0) en un texto
    asyncpg.UntranslatableCharacterError,  # el mismo, dentro de un jsonb
    asyncpg.InvalidTextRepresentationError,
    asyncpg.NumericValueOutOfRangeError,
    asyncpg.StringDataRightTruncationError,
    asyncpg.DatetimeFieldOverflowError,
    asyncpg.InvalidDatetimeFormatError,
)


async def _manejar_dato_imposible(request: Request, exc: Exception) -> JSONResponse:
    """Es un error de los datos, no del servidor: 422. Con 500, cinco peticiones de cualquier cuenta con un carácter
    nulo hacían que el monitor (B-53) apagara el grupo para todos."""
    registrar(logging.WARNING, "dato_que_la_base_no_admite", tipo=type(exc).__name__)
    return respuesta_problema(
        request, 422, "Un dato tiene caracteres o valores que no se pueden guardar; revíselo.", Codigo.DATOS_INVALIDOS
    )


async def _manejar_candado_ocupado(request: Request, exc: Exception) -> JSONResponse:
    """AD-35: la misma operación corre en otra transacción (otra copia del backend). Los módulos lo traducen a su propio
    mensaje; esto es la red por si alguno no lo hace: 409, nunca un 500."""
    return respuesta_problema(
        request, 409, "La misma operación ya está en curso; intente de nuevo en unos segundos.", Codigo.CONFLICTO
    )


def registrar_manejadores_bd(app: FastAPI) -> None:
    """Traduce los errores de la base que no son culpa del código: pool sin conexiones (503), permiso negado (403),
    candado de una operación ocupado (409) y datos que PostgreSQL no puede guardar (422)."""
    app.add_exception_handler(BdNoDisponible, _manejar_bd_no_disponible)
    app.add_exception_handler(CandadoOcupado, _manejar_candado_ocupado)
    app.add_exception_handler(asyncpg.InsufficientPrivilegeError, _manejar_permiso_de_la_base)
    for tipo in _DATOS_IMPOSIBLES:
        app.add_exception_handler(tipo, _manejar_dato_imposible)


# --- «Listo» (AD-31; DISENO_BACKEND §23) --------------------------------------------------------------------------

SEGUNDOS_PRUEBA_DE_LA_BASE: Final = 2.0
_SQL_PRUEBA_DE_LA_BASE: Final = "select 1"


async def la_base_responde(pool: asyncpg.Pool[asyncpg.Record], *, segundos: float = SEGUNDOS_PRUEBA_DE_LA_BASE) -> bool:
    """``True`` si una conexión del pool (rol ``ce_app``) responde ``select 1`` antes de ``segundos``.

    Sin claims ni ``set role``: no lee ninguna tabla ni dato. Al devolver la conexión corre el mismo ``reset`` de
    siempre (verificación y ``DISCARD ALL``). Cualquier falla (pool cerrado o saturado, base caída, tiempo agotado) da
    ``False`` y se registra solo el TIPO de error (nunca su mensaje, que podría traer la dirección de la base).
    """
    try:
        async with asyncio.timeout(segundos):
            async with pool.acquire() as conexion:
                return bool(await conexion.fetchval(_SQL_PRUEBA_DE_LA_BASE) == 1)
    except Exception as exc:
        registrar(logging.WARNING, "salud_lista_base_no_responde", tipo=type(exc).__name__)
        return False


SEGUNDOS_VALIDEZ_PRUEBA: Final = 1.0


class PruebaDeLaBaseCompartida:
    """Una sola prueba de la base a la vez por copia del backend (validación del PR #139, H-V1).

    ``/salud/lista`` es pública: sin esto, cada petición tomaba una conexión del pool (10 como máximo) y 1000 peticiones
    simultáneas sin sesión ocupaban TODO el pool durante segundos y daban 261 falsos 503 con la base sana
    (``docs/backend/VALIDACION_PR_139.md``). Aquí las peticiones simultáneas esperan la MISMA prueba y su resultado se
    reutiliza durante ``segundos_de_validez``: la ruta usa como mucho UNA conexión a la vez. La prueba compartida va
    protegida con ``shield``: si un cliente se desconecta, no se cancela la prueba de los demás.
    """

    def __init__(self, segundos_de_validez: float = SEGUNDOS_VALIDEZ_PRUEBA) -> None:
        self._validez = segundos_de_validez
        self._en_curso: asyncio.Task[bool] | None = None
        self._ultimo = False
        self._vigente_hasta = 0.0

    async def responde(self, pool: asyncpg.Pool[asyncpg.Record]) -> bool:
        bucle = asyncio.get_running_loop()
        if bucle.time() < self._vigente_hasta:
            return self._ultimo
        if self._en_curso is None or self._en_curso.done():
            self._en_curso = asyncio.ensure_future(self._probar(pool))
        return await asyncio.shield(self._en_curso)

    async def _probar(self, pool: asyncpg.Pool[asyncpg.Record]) -> bool:
        resultado = await la_base_responde(pool)
        self._ultimo = resultado
        self._vigente_hasta = asyncio.get_running_loop().time() + self._validez
        return resultado
