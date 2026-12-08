"""Usuario por transacción: la ÚNICA puerta para ejecutar consultas como un usuario (B-22; DISENO_BACKEND §4.2).

El backend se conecta con el rol ``ce_app``, que no puede nada por sí mismo (``supabase/37_rol_aplicacion.sql``). Para
trabajar abre una transacción explícita y, dentro de ella, en este orden (RS-1, 8-dic-2026: 4 viajes a la base en
total, DISENO_BACKEND §25):

1. cambia al rol de trabajo con ``set local role authenticated``;
2. en UNA sola consulta fija con alcance LOCAL a la transacción (``set_config(..., true)``) ``request.jwt.claims`` (el
   payload completo del token ya validado, con ``sub``, ``role = authenticated`` y ``aal`` impuestos por esta función,
   V-05) y ``request.jwt.claim.sub`` (se fijan las dos variables porque cuál lee el ``auth.uid()`` real de Supabase está
   por verificar) y el ``statement_timeout`` (V-05), y devuelve lo que la base ve después;
3. comprueba en Python, con lo que devolvió esa consulta, que ``auth.uid()`` es el ``sub`` pedido y que el rol actual es
   ``authenticated`` (V-01): si no coincide, aborta. Lo mismo se comprueba otra vez justo antes de confirmar (si el
   código del llamador cambió de rol o dejó ``pm.interno`` o ``req.interno`` encendido, no se confirma nada).

Reglas que este módulo hace cumplir y que el candado ``tests/unit/test_candados_sql.py`` vigila (V-02, V-04):

* solo ``set local`` y ``set_config(..., true)``; NUNCA de sesión: un ``SET ROLE`` o ``set_config(..., false)`` pasaría
  la identidad al siguiente usuario de la misma conexión;
* siempre dentro de una transacción explícita; jamás en modo autocommit (donde ``set_config(..., true)`` duraría una
  sola sentencia);
* ``sub`` debe ser un UUID canónico: vacío, nulo o de otro formato → ``UsuarioInvalido`` ANTES de tocar la base. Sin un
  ``sub`` válido ``auth.uid()`` sería nulo y varias funciones se saltan su control (V-01);
* solo SQL con parámetros; ninguna sentencia de este archivo se arma con texto;
* un marcador de la transacción (``transaction_timestamp()``) se toma al empezar y se compara antes de confirmar: un
  ``commit and chain`` (u otra forma de cerrar y abrir otra transacción sin que la envoltura lo note) cambia ese valor y
  se detecta como ``TransaccionEncadenada``. Detecta DESPUÉS de los hechos: lo que se confirmó antes de la cadena no se
  puede deshacer; lo que impide que ocurra es la lista blanca de SQL (``core/sql_permitido.py``).
* el texto de CADA consulta que llega a ``ConexionUsuario`` se revisa otra vez, en tiempo de ejecución, con la misma
  lista blanca que usa el candado de código (``core/sql_permitido.py``; resultado en caché, así que cuesta una
  búsqueda en un diccionario). Lo que el candado de código ya aprobó nunca se rechaza aquí; lo que se arme o se
  cuele de otra forma (``query_to_xml``, ``alter role``, ``commit and chain``...) se rechaza ANTES de enviarse a la
  base, con ``SqlNoPermitido``;
* opción ``verificar_cada_sentencia`` (solo pruebas y desarrollo; en producción apagada): comprueba la identidad
  después de CADA consulta. Cuesta una consulta más por sentencia (ver ``docs/backend/DISENO_BACKEND.md``,
  observaciones). Su valor por defecto lo fija ``CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA`` (``core/config.py``): al
  armar la aplicación, ``main.crear_app`` llama a ``configurar_verificacion_por_sentencia`` con ese valor y desde
  entonces TODA transacción de usuario que no diga lo contrario la usa (una prueba falla si se desconecta:
  ``tests/unit/test_config.py``).

* candado entre copias del backend (AD-35, DISENO_BACKEND §24): con ``candado=CandadoDeAviso.X`` la transacción
  pide, YA como el usuario (después del cambio de rol y de la verificación inicial), el candado de aviso de
  TRANSACCIÓN ``pg_catalog.pg_try_advisory_xact_lock(espacio, operacion)`` con la llave FIJA de esa operación. No
  espera: si otra transacción (de esta u otra copia del backend) lo tiene, aborta con ``CandadoOcupado`` sin haber
  hecho nada. PostgreSQL lo suelta solo al confirmar o deshacer. No crea objetos en la base (función de sistema,
  ejecutable por PUBLIC).

Este es el único archivo de ``src/`` que puede contener ``set_config``, ``set role``, ``request.jwt``, ``pm.interno``
o ``req.interno`` (la marca del script 39 que deja a ``cerrar_requerimiento`` cerrar un requerimiento).
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import datetime
from enum import Enum
from functools import lru_cache
from typing import Any, Final
from uuid import UUID

import asyncpg

from control_entes.core.registro import registrar
from control_entes.core.sesion import Sesion
from control_entes.core.sql_permitido import revisar_sql

# Lo que entrega el pool al tomar una conexión (un proxy que se comporta como asyncpg.Connection)
type ConexionBd = asyncpg.Connection[asyncpg.Record] | asyncpg.pool.PoolConnectionProxy[asyncpg.Record]

ROL_DE_TRABAJO: Final = "authenticated"  # el mismo que usa la Data API; el literal vive en _SQL_CAMBIAR_ROL
# Tiempo máximo de cada sentencia. PROVISIONAL: el valor real que PostgREST aplica al rol authenticated en producción
# está por verificar (V-05, pregunta P-14); Erika lo obtiene con una consulta de solo lectura.
TIMEOUT_SENTENCIA_MS: Final = 8_000
TIMEOUT_MAXIMO_MS: Final = 600_000
ESPERA_POR_CONEXION_S: Final = 5.0
# Revisión del SQL en tiempo de ejecución (lista blanca). Siempre encendida en producción; SOLO las pruebas de
# integración, que mandan SQL de ataque a propósito, la apagan cambiando este valor (``tests/integracion/conftest.py``).
_REVISAR_SQL_POR_DEFECTO = True
# Verificación de identidad tras CADA sentencia. Apagada por defecto; la enciende la variable de entorno
# ``CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA=1`` (solo desarrollo y prueba) por medio de
# ``configurar_verificacion_por_sentencia``, que llama ``main.crear_app`` al armar la aplicación.
_VERIFICAR_POR_SENTENCIA_POR_DEFECTO = False
MAXIMO_BYTES_CLAIMS: Final = 16_384

# RS-1 (8-dic-2026): la transacción la abre y la cierra este módulo con sentencias SIMPLES (protocolo simple de
# PostgreSQL, UN viaje cada una: asyncpg ``Connection.execute`` sin parámetros → ``protocol.query``). Antes se usaba
# ``conexion.transaction()``, que envía el mismo ``BEGIN``/``COMMIT``; hacerlo aquí deja terminar en segundo plano una
# transacción de solo lectura (ver ``_devolver``) sin el aviso de asyncpg por una transacción «administrada» abierta.
_SQL_EMPEZAR: Final = "begin"
_SQL_EMPEZAR_SOLO_LECTURA: Final = "begin read only"
_SQL_CONFIRMAR: Final = "commit"
_SQL_DESHACER: Final = "rollback"
_SQL_CAMBIAR_ROL: Final = "set local role authenticated"
# Fijar el usuario y comprobarlo en UNA sola consulta (antes eran dos: fijar y luego verificar). El CTE MATERIALIZED
# obliga el orden: PostgreSQL produce la fila del CTE (que llama a los set_config) antes de calcular la fila de afuera
# (auth.uid(), current_user...). Si algún día el orden fallara, auth.uid() no daría el usuario pedido y la verificación
# NEGARÍA (nunca concede de más). ``sub_fijado`` (lo que devolvió set_config) se compara también en Python. Va DESPUÉS
# de ``set local role authenticated``: ``auth.uid()`` necesita el permiso de ``authenticated`` sobre el esquema auth
# desde que se analiza la consulta (``ce_app`` no lo tiene).
_SQL_FIJAR_Y_VERIFICAR: Final = (
    "with fijar as materialized (select set_config('request.jwt.claims', $1, true) as claims,"
    " set_config('request.jwt.claim.sub', $2, true) as sub, set_config('statement_timeout', $3, true) as tiempo)"
    " select auth.uid()::text as uid, current_user::text as usuario,"
    " coalesce(current_setting('pm.interno', true), '') as pm_interno,"
    " coalesce(current_setting('req.interno', true), '') as req_interno, transaction_timestamp() as inicio,"
    " f.sub as sub_fijado from fijar f"
)
# Lo mismo y, en la MISMA consulta, el perfil propio para la matriz de permisos (``core/perfiles_bd.py``): rol, activo y
# ``public.current_rol()`` (``supabase/27_admin_exige_codigo.sql:28-42``). El perfil se busca por el ``sub`` que acaba
# de fijarse (columna del CTE: obliga a leerlo DESPUÉS de fijarlo) Y por ``auth.uid()``; la RLS (``profiles_read``,
# ``supabase/05_actividad_informes.sql:35-36``) se aplica igual que antes porque el rol ya es ``authenticated``.
_SQL_FIJAR_VERIFICAR_Y_LEER_PERFIL: Final = (
    "with fijar as materialized (select set_config('request.jwt.claims', $1, true) as claims,"
    " set_config('request.jwt.claim.sub', $2, true) as sub, set_config('statement_timeout', $3, true) as tiempo)"
    " select auth.uid()::text as uid, current_user::text as usuario,"
    " coalesce(current_setting('pm.interno', true), '') as pm_interno,"
    " coalesce(current_setting('req.interno', true), '') as req_interno, transaction_timestamp() as inicio,"
    " f.sub as sub_fijado, p.rol as perfil_rol, p.activo as perfil_activo, public.current_rol() as rol_efectivo"
    " from fijar f left join lateral (select pr.rol, pr.activo from public.profiles pr"
    " where pr.id = f.sub::uuid and pr.id = auth.uid()) p on true"
)
_SQL_TOMAR_CANDADO: Final = "select pg_catalog.pg_try_advisory_xact_lock($1::int4, $2::int4)"
ESPACIO_DE_CANDADOS: Final = 7270  # primer entero de TODAS las llaves del backend («72 70»: Control de Entes)


class CandadoDeAviso(Enum):
    """Operaciones que no deben correr a la vez en dos copias del backend. El valor es la llave fija (espacio,
    operación) del candado; NUNCA se reutiliza un número de operación para otra cosa."""

    CARGA_HISTORICO = (ESPACIO_DE_CANDADOS, 1)  # POST /api/v1/historico/cargas (O1 de §17, AD-35)


# Verificación ANTES DE CONFIRMAR (y tras cada sentencia con ``verificar_cada_sentencia``): UNA consulta (antes dos).
# Si el código del llamador dejó un rol sin permiso sobre el esquema auth (``reset role``, o una cadena de transacción
# que devuelve el rol a ``ce_app``), PostgreSQL la rechaza al analizarla (InsufficientPrivilege): se niega igual (ver
# ``_verificar_identidad``). Lo que compara: el marcador de la transacción (``transaction_timestamp()`` cambia con un
# commit and chain), el rol, las dos marcas internas y ``auth.uid()``.
_SQL_ESTADO_FINAL: Final = (
    "select auth.uid()::text as uid, current_user::text as usuario,"
    " coalesce(current_setting('pm.interno', true), '') as pm_interno,"
    " coalesce(current_setting('req.interno', true), '') as req_interno, transaction_timestamp() as inicio"
)
# Estado de una conexión que vuelve al pool (se comprueba ANTES de ``DISCARD ALL``, ``core/bd.py``): sin rol cambiado,
# sin claims, sin las marcas internas, sin sentencias preparadas con nombre (hallazgo del validador, 2-dic-2026) y SIN
# ESQUEMA TEMPORAL: ``DISCARD ALL`` borra las funciones, tipos, dominios y tablas temporales, pero el esquema pg_temp_N
# sigue existiendo; si existe, algún usuario creó objetos temporales o hizo referencia a pg_temp y la conexión se
# descarta (hallazgo del 2.º validador). RS-1: antes había una SEGUNDA comprobación después de ``DISCARD ALL``; lo único
# que esa veía y ``DISCARD ALL`` no limpia es el esquema temporal, que no cambia con ``DISCARD ALL`` y ahora se mira
# aquí. Lo demás que miraba (rol, variables, preparadas, cursores) es justamente lo que ``DISCARD ALL`` deja en cero
# (documentación de PostgreSQL 17, DISCARD: equivale a CLOSE ALL, SET SESSION AUTHORIZATION DEFAULT, RESET ALL,
# DEALLOCATE ALL, UNLISTEN *, pg_advisory_unlock_all, DISCARD PLANS/TEMP/SEQUENCES). Se ahorran dos viajes por
# transacción.
_SQL_ESTADO_LIMPIO: Final = (
    "select current_user::text as usuario, session_user::text as sesion,"
    " coalesce(current_setting('request.jwt.claims', true), '') as claims,"
    " coalesce(current_setting('request.jwt.claim.sub', true), '') as sub,"
    " coalesce(current_setting('pm.interno', true), '') as pm_interno,"
    " coalesce(current_setting('req.interno', true), '') as req_interno,"
    " pg_catalog.pg_my_temp_schema()::int as esquema_temporal,"
    " (select count(*) from pg_catalog.pg_class where relnamespace = pg_catalog.pg_my_temp_schema()) as temporales,"
    " (select count(*) from pg_catalog.pg_prepared_statements) as preparadas"
)
# Palabras con las que empieza una sentencia que termina o encadena la transacción (``commit and chain``,
# ``rollback and chain``, ``end and chain``, ``commit; begin``...). Solo sirve para DECIR el motivo cuando la
# verificación final falla por falta de permiso (ver ``_verificar_identidad``); no decide si se confirma: eso lo decide
# siempre la verificación, que niega en todos los casos.
_CONTROL_DE_TRANSACCION: Final = ("commit", "end", "rollback", "abort", "begin", "start")
_ESPACIOS_Y_PARENTESIS: Final = " \t\r\n("


class ErrorContextoBd(Exception):
    """No se pudo (o no se debe) ejecutar nada como ese usuario."""


class UsuarioInvalido(ErrorContextoBd):
    """``sub``, ``aal``, claims o tiempo máximo inválidos: se rechaza antes de tocar la base."""


class IdentidadNoVerificada(ErrorContextoBd):
    """La base no reconoce al usuario pedido (``auth.uid()`` o el rol actual no coinciden): se aborta la transacción."""


class ConexionContaminada(ErrorContextoBd):
    """Una conexión volvió al pool con rol, claims o marcas de un usuario: es un error de programación (V-02)."""


class TransaccionAbortada(ErrorContextoBd):
    """Un error de SQL abortó la transacción y la aplicación lo atrapó: no se confirma nada."""


class TransaccionTerminada(ErrorContextoBd):
    """Una sentencia del llamador (``commit``, ``rollback``...) terminó la transacción del contexto.

    Lo ya ejecutado pudo quedar confirmado sin la verificación final; lo que se detiene es todo lo que vendría después,
    que correría fuera de la transacción y sin la identidad del usuario.
    """


class TransaccionEncadenada(IdentidadNoVerificada):
    """La transacción cambió durante el contexto (``commit and chain`` o equivalente): no se confirma nada más."""


class SqlNoPermitido(ErrorContextoBd):
    """El texto de una consulta no está en la lista blanca (``core/sql_permitido.py``): no se envió a la base."""


class BdNoDisponible(ErrorContextoBd):
    """No hubo una conexión libre dentro del tiempo de espera (pool saturado)."""


class CandadoOcupado(ErrorContextoBd):
    """Otra transacción (de esta u otra copia del backend) tiene el candado de la misma operación: no se hizo nada."""

    def __init__(self, candado: CandadoDeAviso) -> None:
        super().__init__(f"La operación {candado.name} ya está en curso en otra transacción.")
        self.candado = candado


def validar_sub(sub: object) -> str:
    """Devuelve el UUID canónico (minúsculas, con guiones) o falla. Rechaza vacío, nulo, UUID nulo y otros formatos."""
    if not isinstance(sub, str) or not sub:
        raise UsuarioInvalido("El usuario (sub) falta o está vacío.")
    try:
        canonico = str(UUID(sub))
    except ValueError as exc:
        raise UsuarioInvalido("El usuario (sub) no es un UUID válido.") from exc
    if sub.lower() != canonico:  # rechaza 32 hex sin guiones, llaves, «urn:uuid:», espacios y dígitos no ASCII
        raise UsuarioInvalido("El usuario (sub) no está en formato UUID canónico.")
    if int(UUID(canonico)) == 0:
        raise UsuarioInvalido("El usuario (sub) no puede ser el UUID nulo.")
    return canonico


def _validar_aal(aal: object) -> str:
    if aal not in ("aal1", "aal2"):
        raise UsuarioInvalido("El nivel de verificación (aal) debe ser aal1 o aal2.")
    return str(aal)


def _validar_timeout(timeout_ms: object) -> str:
    if isinstance(timeout_ms, bool) or not isinstance(timeout_ms, int) or not 1 <= timeout_ms <= TIMEOUT_MAXIMO_MS:
        raise UsuarioInvalido(f"El tiempo máximo por sentencia debe ser un entero de 1 a {TIMEOUT_MAXIMO_MS} ms.")
    return str(timeout_ms)


def _armar_claims(sesion: Sesion, sub: str, aal: str) -> str:
    """Payload completo del token (V-05) con ``sub``, ``role`` y ``aal`` impuestos: el token no decide su propio rol."""
    claims: dict[str, Any] = dict(sesion.claims)
    claims.update({"sub": sub, "role": ROL_DE_TRABAJO, "aal": aal})
    try:
        texto = json.dumps(claims, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
    except (TypeError, ValueError) as exc:
        raise UsuarioInvalido("Los claims del token no se pueden convertir a JSON.") from exc
    if len(texto.encode("ascii")) > MAXIMO_BYTES_CLAIMS:
        raise UsuarioInvalido("Los claims del token son demasiado grandes.")
    return texto


def configurar_verificacion_por_sentencia(activa: bool) -> None:
    """Fija si, por defecto, cada transacción de usuario verifica la identidad tras CADA sentencia (variable
    ``CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA``). La llama ``main.crear_app`` con el valor de la configuración; el
    candado de código prohíbe llamarla desde otro archivo de ``src/``."""
    global _VERIFICAR_POR_SENTENCIA_POR_DEFECTO
    _VERIFICAR_POR_SENTENCIA_POR_DEFECTO = bool(activa)


@lru_cache(maxsize=4096)
def _cebd_problemas_del_sql(consulta: str) -> tuple[str, ...]:
    """Motivos por los que la consulta no pasa la lista blanca (vacío = pasa). En caché: son constantes."""
    return tuple(revisar_sql(consulta))


class ConexionUsuario:
    """La conexión de UNA transacción de usuario. Solo ofrece consultas con parámetros y deja de servir al terminar.

    Todos sus nombres internos llevan el prefijo ``_cebd_`` (``_cebd_conexion``, ``_cebd_viva``...). El candado de
    código (``tests/unit/test_candados_sql.py``) rechaza fuera de este archivo cualquier nombre con ese prefijo; así
    reconoce lo suyo sin dar falsas alarmas con nombres genéricos como ``_activa`` o ``_cerrar`` en el código ajeno.
    """

    __slots__ = ("_cebd_activa", "_cebd_conexion", "_cebd_control", "_cebd_revisar_sql", "_cebd_verificar")

    def __init__(
        self,
        conexion: ConexionBd,
        verificar: Callable[[], Awaitable[None]] | None = None,
        revisar_sql: bool = True,
    ) -> None:
        self._cebd_conexion: ConexionBd | None = conexion
        self._cebd_activa = True
        self._cebd_verificar = verificar  # solo con ``verificar_cada_sentencia`` (pruebas y desarrollo)
        self._cebd_revisar_sql = revisar_sql
        # ¿El llamador envió una sentencia que termina o encadena la transacción? Solo para decir el motivo exacto si la
        # verificación falla (``_verificar_identidad``); la decisión de no confirmar no depende de esto.
        self._cebd_control = False

    def _cebd_viva(self) -> ConexionBd:
        if not self._cebd_activa or self._cebd_conexion is None:
            raise ErrorContextoBd("La conexión del usuario ya terminó: no se puede usar fuera de su transacción.")
        return self._cebd_conexion

    def _cebd_permitir(self, consulta: str) -> None:
        if consulta.lstrip(_ESPACIOS_Y_PARENTESIS).lower().startswith(_CONTROL_DE_TRANSACCION):
            self._cebd_control = True
        if self._cebd_revisar_sql:
            problemas = _cebd_problemas_del_sql(consulta)
            if problemas:
                raise SqlNoPermitido("Consulta rechazada por la lista blanca de SQL: " + "; ".join(problemas[:3]))

    def _cebd_cerrar(self) -> None:
        self._cebd_activa = False
        self._cebd_conexion = None

    async def _cebd_sigue_en_transaccion(self, conexion: ConexionBd) -> None:
        if not conexion.is_in_transaction():
            self._cebd_cerrar()
            raise TransaccionTerminada("Una sentencia terminó la transacción del usuario: no se ejecuta nada más.")
        if self._cebd_verificar is not None:
            await self._cebd_verificar()

    # Las consultas llegan como constantes del código del llamador (el candado de código exige que sean literales o
    # constantes de módulo); los valores SIEMPRE por parámetros ($1, $2, ...).
    async def fetch(self, consulta: str, *parametros: object) -> list[asyncpg.Record]:
        conexion = self._cebd_viva()
        self._cebd_permitir(consulta)
        resultado = await conexion.fetch(consulta, *parametros)  # sql-literal-ok
        await self._cebd_sigue_en_transaccion(conexion)
        return resultado

    async def fetchrow(self, consulta: str, *parametros: object) -> asyncpg.Record | None:
        conexion = self._cebd_viva()
        self._cebd_permitir(consulta)
        resultado = await conexion.fetchrow(consulta, *parametros)  # sql-literal-ok
        await self._cebd_sigue_en_transaccion(conexion)
        return resultado

    async def fetchval(self, consulta: str, *parametros: object) -> Any:
        conexion = self._cebd_viva()
        self._cebd_permitir(consulta)
        resultado = await conexion.fetchval(consulta, *parametros)  # sql-literal-ok
        await self._cebd_sigue_en_transaccion(conexion)
        return resultado

    async def execute(self, consulta: str, *parametros: object) -> str:
        conexion = self._cebd_viva()
        self._cebd_permitir(consulta)
        resultado = await conexion.execute(consulta, *parametros)  # sql-literal-ok
        await self._cebd_sigue_en_transaccion(conexion)
        return resultado


def _comprobar_estado(estado: asyncpg.Record | None, sub: str, cuando: str, inicio: datetime | None) -> datetime:
    """Compara en Python el estado leído de la base con el usuario pedido; devuelve el marcador de la transacción.

    ``inicio`` es el marcador tomado al empezar (``None`` la primera vez, que es cuando se toma). El orden de las
    comprobaciones es el de siempre: primero si sigue siendo LA MISMA transacción; luego rol, marcas y usuario.
    """
    if estado is None:  # pragma: no cover - un SELECT sin FROM (o de un CTE de una fila) siempre devuelve una fila
        raise IdentidadNoVerificada(f"No se pudo leer el estado de la transacción ({cuando}).")
    marcador: datetime = estado["inicio"]
    if inicio is not None and marcador != inicio:
        raise TransaccionEncadenada(
            f"La transacción del usuario cambió mientras corría (commit and chain o equivalente) ({cuando})."
        )
    if estado["usuario"] != ROL_DE_TRABAJO:
        raise IdentidadNoVerificada(f"El rol actual no es {ROL_DE_TRABAJO} ({cuando}).")
    if estado["pm_interno"] != "":
        raise IdentidadNoVerificada(f"La marca interna de planes quedó encendida ({cuando}).")
    if estado["req_interno"] != "":  # script 39 (H10): la marca que deja cerrar un requerimiento sin la función
        raise IdentidadNoVerificada(f"La marca interna de requerimientos quedó encendida ({cuando}).")
    if inicio is None and estado["sub_fijado"] != sub:
        raise IdentidadNoVerificada(f"El usuario fijado no es el pedido ({cuando}).")
    if estado["uid"] != sub:
        raise IdentidadNoVerificada(f"auth.uid() no coincide con el usuario pedido ({cuando}).")
    return marcador


async def _verificar_identidad(
    conexion: ConexionBd, sub: str, cuando: str, inicio: datetime, hubo_control: Callable[[], bool]
) -> None:
    """Verificación antes de confirmar (y tras cada sentencia, si se pidió): UNA consulta y la comparación en Python.

    Si el rol actual ya no puede usar el esquema auth (el llamador hizo ``reset role`` o una cadena devolvió el rol a
    ``ce_app``), PostgreSQL rechaza la consulta: se niega igual. Para decir el motivo exacto se mira si el llamador
    envió una sentencia de control de transacción (``hubo_control``): entonces es ``TransaccionEncadenada``.
    """
    try:
        estado = await conexion.fetchrow(_SQL_ESTADO_FINAL)
    except asyncpg.InFailedSQLTransactionError as exc:
        raise TransaccionAbortada("Un error de SQL abortó la transacción: no se confirma nada.") from exc
    except asyncpg.InsufficientPrivilegeError as exc:
        if hubo_control():
            raise TransaccionEncadenada(
                f"La transacción del usuario cambió mientras corría (commit and chain o equivalente) ({cuando})."
            ) from exc
        raise IdentidadNoVerificada(f"El rol actual ya no es {ROL_DE_TRABAJO} ({cuando}).") from exc
    _comprobar_estado(estado, sub, cuando, inicio)


async def verificar_estado_limpio(conexion: ConexionBd, rol_de_conexion: str) -> None:
    """Falla con ``ConexionContaminada`` si la conexión conserva rol, claims, marcas, sentencias preparadas o un esquema
    temporal de un usuario (V-02). Lo llama el ``reset`` del pool (``core/bd.py``) al devolver cada conexión, ANTES de
    ``DISCARD ALL`` (que taparía el error). Si falla, asyncpg termina la conexión y el pool abre otra.
    """
    fila = await conexion.fetchrow(_SQL_ESTADO_LIMPIO)
    if fila is None:  # pragma: no cover - un SELECT sin FROM siempre devuelve una fila
        raise ConexionContaminada("No se pudo leer el estado de la conexión.")
    problemas: list[str] = []
    if fila["usuario"] != rol_de_conexion or fila["sesion"] != rol_de_conexion:
        problemas.append("rol distinto del de conexión")
    if fila["claims"] != "" or fila["sub"] != "":
        problemas.append("claims de usuario sin limpiar")
    if fila["pm_interno"] != "":
        problemas.append("marca interna de planes encendida")
    if fila["req_interno"] != "":
        problemas.append("marca interna de requerimientos encendida")
    if fila["temporales"] or fila["preparadas"]:
        problemas.append("tablas temporales o sentencias preparadas de un usuario")
    if fila["esquema_temporal"] != 0:
        problemas.append("esquema temporal creado en la sesión")
    if conexion.is_in_transaction():
        problemas.append("transacción abierta")
    if problemas:
        raise ConexionContaminada("Conexión contaminada al volver al pool: " + ", ".join(problemas) + ".")


# --- Devolver la conexión SIN hacer esperar la respuesta (RS-1) -----------------------------------------------------
# asyncpg espera la limpieza (``reset``) dentro de ``Pool.release`` (asyncpg 0.32.0 ``pool.py`` ``release`` →
# ``PoolConnectionHolder.release`` → ``self._pool._reset``). Antes la petición esperaba eso; ahora lo hace una tarea
# aparte. Es SEGURO porque asyncpg devuelve la conexión a la cola del pool solo DESPUÉS de limpiarla
# (``PoolConnectionHolder.release`` llama a ``_release()`` al final, que hace ``_queue.put_nowait``): ninguna otra
# petición puede tomarla antes. Si la limpieza falla, asyncpg termina la conexión. ``Pool.close`` espera a que todas las
# conexiones vuelvan (``wait_until_released``), así que al apagar no queda ninguna a medias.
_DEVOLUCIONES: set[asyncio.Task[None]] = set()


async def _devolver(
    pool: asyncpg.Pool[asyncpg.Record], conexion: asyncpg.pool.PoolConnectionProxy[asyncpg.Record], deshacer: bool
) -> None:
    if deshacer:
        # Transacción de solo lectura que ya respondió, o una que falló: se deshace aquí, fuera del camino de la
        # respuesta. Si no se puede, el ``reset`` del pool (asyncpg ``Connection._reset``) hace ROLLBACK o la termina.
        try:
            if not conexion.is_closed() and conexion.is_in_transaction():
                await conexion.execute(_SQL_DESHACER)
        except Exception as exc:
            registrar(logging.WARNING, "conexion_sin_deshacer", tipo=type(exc).__name__)
    try:
        await pool.release(conexion)
    except ConexionContaminada:
        # asyncpg ya terminó esa conexión (no se reutiliza). Se avisa; la petición ya respondió.
        registrar(logging.ERROR, "conexion_descartada", motivo="contaminada")
    except Exception as exc:
        registrar(logging.ERROR, "conexion_descartada", motivo="error_al_devolver", tipo=type(exc).__name__)


def _devolver_sin_esperar(
    pool: asyncpg.Pool[asyncpg.Record], conexion: asyncpg.pool.PoolConnectionProxy[asyncpg.Record], deshacer: bool
) -> None:
    tarea = asyncio.get_running_loop().create_task(_devolver(pool, conexion, deshacer))
    _DEVOLUCIONES.add(tarea)  # referencia fuerte: una tarea sin referencia puede desaparecer antes de terminar
    tarea.add_done_callback(_DEVOLUCIONES.discard)


async def esperar_devoluciones() -> None:
    """Espera a que terminen las devoluciones en curso (de este bucle de eventos). Para las pruebas y para medir."""
    bucle = asyncio.get_running_loop()
    while pendientes := [t for t in _DEVOLUCIONES if t.get_loop() is bucle and not t.done()]:
        await asyncio.gather(*pendientes, return_exceptions=True)


async def _tomar_conexion(
    pool: asyncpg.Pool[asyncpg.Record], espera_s: float
) -> asyncpg.pool.PoolConnectionProxy[asyncpg.Record]:
    try:
        return await pool.acquire(timeout=espera_s)
    except TimeoutError as exc:
        raise BdNoDisponible("No hay conexiones libres a la base de datos.") from exc


async def _empezar_como_usuario(
    conexion: ConexionBd, solo_lectura: bool, con_perfil: bool, claims: str, sub: str, tiempo_ms: str
) -> asyncpg.Record | None:
    """Abre la transacción y fija y comprueba al usuario: 4 viajes (BEGIN, SET LOCAL ROLE y una consulta preparada,
    que en asyncpg con ``statement_cache_size=0`` son dos: preparar y ejecutar). ``con_perfil``: la misma consulta
    lee también el perfil propio (``leer_perfil_propio``)."""
    if solo_lectura:
        await conexion.execute(_SQL_EMPEZAR_SOLO_LECTURA)
    else:
        await conexion.execute(_SQL_EMPEZAR)
    await conexion.execute(_SQL_CAMBIAR_ROL)
    if con_perfil:
        return await conexion.fetchrow(_SQL_FIJAR_VERIFICAR_Y_LEER_PERFIL, claims, sub, tiempo_ms)
    return await conexion.fetchrow(_SQL_FIJAR_Y_VERIFICAR, claims, sub, tiempo_ms)


@asynccontextmanager
async def contexto_de_usuario(
    pool: asyncpg.Pool[asyncpg.Record],
    sesion: Sesion,
    *,
    timeout_sentencia_ms: int = TIMEOUT_SENTENCIA_MS,
    solo_lectura: bool = False,
    espera_s: float = ESPERA_POR_CONEXION_S,
    verificar_cada_sentencia: bool | None = None,
    revisar_sql: bool | None = None,
    candado: CandadoDeAviso | None = None,
) -> AsyncIterator[ConexionUsuario]:
    """Transacción explícita que actúa como el usuario de ``sesion``. Confirma al salir sin error; si no, deshace.

    Uso::

        async with contexto_de_usuario(pool, sesion) as bd:
            filas = await bd.fetch(CONSULTA, parametro)

    ``verificar_cada_sentencia`` comprueba usuario, rol y transacción después de CADA consulta, no solo al empezar y
    antes de confirmar. ``None`` (lo normal) toma el valor de ``CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA`` (apagado por
    defecto; la configuración lo rechaza en producción); solo las pruebas lo pasan explícito (el candado de código lo
    prohíbe en ``src/``). ``revisar_sql`` (por defecto, SIEMPRE encendido) rechaza antes de enviarla cualquier
    consulta que no pase la lista blanca de ``core/sql_permitido.py``. ``candado`` (AD-35): ver el inicio del módulo;
    si está ocupado, ``CandadoOcupado`` y la transacción se deshace sin haber ejecutado nada del llamador.

    Viajes a la base (RS-1, DISENO_BACKEND §25): 4 para empezar, 2 por cada consulta del llamador, 2 de la verificación
    final y, si es de escritura, 1 del COMMIT. Una transacción de solo lectura se deshace DESPUÉS, en segundo plano,
    junto con la limpieza de la conexión: la petición no espera esos viajes. Una de escritura que falló se deshace
    ANTES de responder (1 viaje, solo en el camino del error) y la limpieza sigue en segundo plano.
    """
    if candado is not None and not isinstance(candado, CandadoDeAviso):
        raise TypeError("candado debe ser un CandadoDeAviso (llave fija declarada en core/contexto_bd.py)")
    sub = validar_sub(sesion.sub)
    aal = _validar_aal(sesion.aal)
    timeout = _validar_timeout(timeout_sentencia_ms)
    claims = _armar_claims(sesion, sub, aal)

    conexion = await _tomar_conexion(pool, espera_s)
    confirmada = False
    try:
        estado = await _empezar_como_usuario(conexion, solo_lectura, False, claims, sub, timeout)
        inicio = _comprobar_estado(estado, sub, "al empezar", None)
        if candado is not None and await conexion.fetchval(_SQL_TOMAR_CANDADO, *candado.value) is not True:
            raise CandadoOcupado(candado)

        revisar = _REVISAR_SQL_POR_DEFECTO if revisar_sql is None else revisar_sql
        verificar = (
            _VERIFICAR_POR_SENTENCIA_POR_DEFECTO if verificar_cada_sentencia is None else verificar_cada_sentencia
        )
        envoltura = ConexionUsuario(conexion, None, revisar)

        def hubo_control() -> bool:
            return envoltura._cebd_control

        async def comprobar() -> None:
            await _verificar_identidad(conexion, sub, "tras la sentencia", inicio, hubo_control)

        if verificar:
            envoltura._cebd_verificar = comprobar
        try:
            yield envoltura
            await _verificar_identidad(conexion, sub, "antes de confirmar", inicio, hubo_control)
        finally:
            envoltura._cebd_cerrar()
        if not solo_lectura:
            await conexion.execute(_SQL_CONFIRMAR)
            confirmada = True
    finally:
        # Solo lectura (sin candado): lo leído ya se verificó antes de salir; terminarla con ROLLBACK o con COMMIT da lo
        # mismo y se hace fuera del camino de la respuesta. Escritura que NO se confirmó (o una con candado de aviso):
        # se deshace AQUÍ, antes de responder, para que sus candados de filas y el de AD-35 no sigan tomados mientras
        # el usuario ya recibió el error y reintenta (validación de RS-1, VALIDACION_RS1.md H-1). Solo cuesta en el
        # camino del error; la devolución se programa SIEMPRE, también si este ROLLBACK falla o se cancela.
        try:
            if not confirmada and (not solo_lectura or candado is not None):
                await _deshacer_ahora(conexion)
        finally:
            _devolver_sin_esperar(pool, conexion, deshacer=not confirmada)


async def _deshacer_ahora(conexion: ConexionBd) -> None:
    try:
        if not conexion.is_closed() and conexion.is_in_transaction():
            await conexion.execute(_SQL_DESHACER)
    except Exception as exc:  # la devolución en segundo plano (o el reset del pool) lo intenta de nuevo o la termina
        registrar(logging.WARNING, "conexion_sin_deshacer", tipo=type(exc).__name__)


async def leer_perfil_propio(
    pool: asyncpg.Pool[asyncpg.Record], sesion: Sesion, *, espera_s: float = ESPERA_POR_CONEXION_S
) -> asyncpg.Record | None:
    """Perfil propio para la matriz de permisos (``core/perfiles_bd.py``): UNA transacción de solo lectura, 4 viajes.

    Fija y comprueba al usuario y lee el perfil EN LA MISMA consulta (``_SQL_FIJAR_VERIFICAR_Y_LEER_PERFIL``): no corre
    ningún código del llamador entre la verificación y la lectura, así que no hace falta otra verificación al final.
    Devuelve la fila con ``perfil_rol``, ``perfil_activo`` y ``rol_efectivo`` (``perfil_rol`` nulo si no hay perfil), o
    falla con ``IdentidadNoVerificada`` si la base no reconoce al usuario. La transacción se termina en segundo plano.
    """
    sub = validar_sub(sesion.sub)
    aal = _validar_aal(sesion.aal)
    timeout = _validar_timeout(TIMEOUT_SENTENCIA_MS)
    claims = _armar_claims(sesion, sub, aal)
    conexion = await _tomar_conexion(pool, espera_s)
    try:
        estado = await _empezar_como_usuario(conexion, True, True, claims, sub, timeout)
        _comprobar_estado(estado, sub, "al leer el perfil", None)
        return estado
    finally:
        _devolver_sin_esperar(pool, conexion, deshacer=True)
