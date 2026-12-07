"""B-22b: candados de código para el usuario por transacción y el SQL (observaciones V-02 y V-04 del validador).

Reglas que se revisan en todo ``src/control_entes`` (leyendo el árbol sintáctico, no el texto: los comentarios y los
docstrings no cuentan):

1. ``set role``, ``set session authorization``, ``reset role``, ``set_config(``, ``request.jwt`` y ``pm.interno`` SOLO
   pueden aparecer en ``core/contexto_bd.py``. Son la forma de cambiar de identidad o de apagar las guardas de planes:
   una sola puerta, probada a fondo (V-04: una inyección de SQL no debe poder suplantar a nadie).
2. Nada de SQL armado con texto: ni f-strings con valores, ni ``+``, ni ``%``, ni ``.format()`` sobre texto que
   parezca SQL. Los valores van por parámetros (``$1``, ``$2``...). Esto rige TAMBIÉN para ``core/contexto_bd.py``.
3. El primer argumento de ``fetch``, ``fetchrow``, ``fetchval``, ``execute``... debe ser un texto literal o una
   constante de módulo. Solo ``core/contexto_bd.py`` y ``core/bd.py`` pueden usar la marca ``# sql-literal-ok`` en
   la línea.

Primera ronda del validador (2-dic-2026): estas formas pasaban sin aviso y PostgreSQL 17 las ejecutó: comentarios de SQL
entre palabras (``set/**/role``), identificadores con escapes ``U&"..."``, bloques ``do`` con SQL dinámico partido,
``commit``/``rollback`` del llamador, ``pg_settings``, la consulta como argumento con nombre (``query=``), ``getattr`` y
los métodos ``prepare``, ``cursor``, ``fetchmany`` y ``copy_from_query``.

SEGUNDA ronda (2-dic-2026): el segundo validador mostró que una lista NEGRA siempre deja una forma sin nombrar
(``query_to_xml``, ``ts_stat``, ``alter role ... set``, ``commit and chain``, funciones y tipos temporales, objetos
grandes).
Se cambió por una LISTA BLANCA: todo texto SQL que llega a los métodos de consulta (literal o constante de módulo con un
solo enlace) pasa por ``core/sql_permitido.revisar_sql``: una sola sentencia; empieza por select, insert, update,
delete o
with; toda llamada ``nombre(`` está en la lista de funciones; sin identificadores entre comillas, ``U&``, ``E'...'`` ni
menciones de ``pg_*``, ``set_config``, ``request.jwt``, ``pm.interno`` o ``role``. ``core/bd.py`` y
``core/contexto_bd.py``
(los dos únicos con la marca de excepción) solo deben cumplir la regla de una sola sentencia. Además: constantes con un
único enlace (otro valor no puede colarse por reasignación o parámetro del mismo nombre), nada de ``**`` en una
consulta,
nada de ``eval``/``exec``/``globals``... y nada de tocar la conexión interna de ``ConexionUsuario``.

QUÉ PROTEGE Y QUÉ NO (ronda 3, 4-dic-2026). Los candados protegen contra ERRORES y DESCUIDOS del propio código del
backend (un módulo que arma SQL con texto, toca una conexión cruda o apaga una revisión sin darse cuenta). NO protegen
contra código malicioso: quien ejecuta Python dentro del backend con la credencial de ``ce_app`` puede suplantar a
cualquier usuario (el validador lo mostró con una conexión cruda del pool y texto partido). Contra código malicioso las
barreras son otras: la revisión de cada PR, las dependencias fijadas por huella (``uv.lock``), los permisos mínimos de
``ce_app`` (``supabase/37_rol_aplicacion.sql``) y la RLS de la base. El usuario final NUNCA controla texto SQL.

RONDA 3: se endureció lo barato. Fuera de ``core/contexto_bd.py`` también se rechazan: el nombre de un interno de la
puerta única (``_cebd_conexion``, ``_cebd_permitir``, ``_cebd_problemas_del_sql``...) como atributo, como nombre,
como importación o como texto literal (``getattr``/``setattr``/``delattr``/``attrgetter``); ``vars()`` y ``__dict__``;
``ConexionUsuario(...)`` y sus subclases; un método de consulta nombrado sin llamarlo (alias o ``functools.partial``);
``pool.acquire``, ``asyncpg.connect`` y ``asyncpg.create_pool`` fuera de ``core/``; y texto partido con ``+`` que
junta una palabra prohibida. Las 9 formas A1 a A9 del validador están sembradas más abajo y FALLAN si se quita la
regla (mutación comprobada en la bitácora).

RONDA 4 (4-dic-2026): (a) la regla 7 de la lista blanca pasó a lista BLANCA (``core/esquema_conocido.py``): la notación
de atributo sobre una expresión, un parámetro o un alias que no sea una columna conocida se rechaza (bloqueante N2 del
validador); (b) los internos de ``ConexionUsuario`` llevan el prefijo ``_cebd_`` y el candado mira ese prefijo (antes
nombres genéricos como ``_activa`` o ``_cerrar`` daban falsa alarma en código ajeno); (c) de ``asyncpg`` fuera de
``core/`` solo se admiten TIPOS (``Record``, ``Connection``, ``Pool``, errores), también por ``asyncpg.connection`` y
``asyncpg.pool``; (d) ``acquire``, los métodos de consulta y los atributos privados se vigilan solo sobre un pool (un
nombre con «pool», un alias suyo o ``create_pool()``), así ``asyncio.Lock().acquire()`` no alarma; (e) formas baratas
«con mala intención»: ``getattr``/``setattr`` guardados en una variable o importados con alias, ``inspect``/``gc``/
marcos de pila, ``__slots__``/``__wrapped__``/``__kwdefaults__``/``__reduce_ex__``, ``bytes.decode()``, ``match`` con
``ConexionUsuario``, ``sys.modules``, asignar atributos a la clase. Lo que un análisis del árbol no puede detener
(``ctypes``, otro controlador de PostgreSQL, un proceso nuevo) queda como LÍMITE CONOCIDO con ``xfail`` estricto.

RONDA 5 (4-dic-2026, observación O-4 del validador de la ronda 4): (a) ``core.bd`` y ``crear_pool`` solo se importan
desde ``core/`` y ``main.py``; (b) todo nombre anotado con ``asyncpg.Pool`` es un pool; (c) sin falsas alarmas: ``Pool``
de ``multiprocessing``/``concurrent`` con ``.terminate()``, ``isinstance(v, asyncpg.pgproto.pgproto.UUID)`` y una
variable ``spool`` (el nombre se parte en palabras, ya no se busca «pool» como subcadena). Los pools que el análisis no
puede reconocer (sin anotar y con otro nombre) están como límites conocidos con ``xfail`` estricto.

La última prueba SIEMBRA ejemplos prohibidos en una copia del árbol y comprueba que el candado los detecta.
"""

from __future__ import annotations

import ast
import re
import shutil
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import pytest

from control_entes.core.sql_permitido import FUNCIONES_PERMITIDAS, FUNCIONES_PUBLIC, revisar_sql
from tests.conftest import RAIZ_BACKEND, RAIZ_REPOSITORIO

CODIGO = RAIZ_BACKEND / "src" / "control_entes"
PUERTA_UNICA = "core/contexto_bd.py"
PUEDEN_USAR_LA_MARCA = {"core/contexto_bd.py", "core/bd.py"}
MARCA = "sql-literal-ok"
# Textos que solo un archivo del núcleo puede traer tal cual (el reinicio completo de la conexión al devolverla).
TEXTOS_PROPIOS = {"core/bd.py": {"discard all"}}
# Este archivo ES la lista de lo permitido y por eso nombra lo prohibido (set_config, request.jwt...) en su patrón.
NOMBRA_LO_PROHIBIDO = {"core/sql_permitido.py"}
# Internos de ConexionUsuario y de contexto_bd: solo contexto_bd.py los toca (p. ej. para apagar la revisión de SQL).
# Los de la clase llevan el prefijo único ``_cebd_`` (ronda 4: nombres genéricos como ``_activa`` o ``_cerrar`` daban
# falsa alarma en código ajeno); los dos de módulo tienen nombres largos y únicos y no se renombraron.
PREFIJO_DE_INTERNOS = "_cebd_"
INTERNOS_SIN_PREFIJO = frozenset({"_REVISAR_SQL_POR_DEFECTO", "_VERIFICAR_POR_SENTENCIA_POR_DEFECTO"})
LLAMADAS_DINAMICAS = {"eval", "exec", "compile", "globals", "__import__"}
# Formas de llegar a un atributo por su nombre o de saltarse el acceso normal a un objeto
ACCESO_POR_NOMBRE = {"getattr", "setattr", "delattr", "attrgetter", "methodcaller"}
ESCRITURA_POR_NOMBRE = {"setattr", "delattr"}
ATRIBUTOS_DE_BAJO_NIVEL = {
    "__dict__",
    "__getattribute__",
    "__setattr__",
    "__delattr__",
    # ronda 4 (formas baratas del validador: recorrer los espacios, llegar al valor por defecto de una función...)
    "__slots__",
    "__wrapped__",
    "__kwdefaults__",
    "__defaults__",
    "__globals__",
    "__closure__",
    "__code__",
    "__subclasses__",
    "__reduce__",
    "__reduce_ex__",
    "__getstate__",
}
# Introspección que enumera objetos o atributos sin nombrarlos (inspect y gc): no la necesita el código de un módulo
INTROSPECCION = {
    "getattr_static",
    "getmembers",
    "getmembers_static",
    "get_objects",
    "get_referrers",
    "get_referents",
    # marcos de pila: sus variables locales traen la conexión cruda de contexto_de_usuario
    "_getframe",
    "currentframe",
    "getouterframes",
    "getinnerframes",
    "f_locals",
    "f_back",
    "f_globals",
    "tb_frame",
    "gi_frame",
    "cr_frame",
    "ag_frame",
}
CLASE_DE_LA_PUERTA = "ConexionUsuario"
# Fuera de core/ de asyncpg solo se usan TIPOS (anotar con asyncpg.Record, capturar un error de PostgreSQL...)
TIPOS_DE_ASYNCPG = frozenset({"Record", "Connection", "Pool", "PoolConnectionProxy", "Range"})
SUFIJOS_DE_TIPOS_DE_ASYNCPG = ("Error", "Warning", "Message")  # excepciones: asyncpg.UniqueViolationError, ...
METODOS_DEL_POOL = {"acquire", "release", "terminate", "expire_connections"}  # además de METODOS_DE_CONSULTA
CREADORES_DE_POOL = {"create_pool", "crear_pool"}


def es_interno(nombre: str) -> bool:
    """Un nombre interno de la puerta única: lleva el prefijo ``_cebd_`` o es uno de los dos de módulo."""
    return nombre.startswith(PREFIJO_DE_INTERNOS) or nombre in INTERNOS_SIN_PREFIJO


# Tipos de datos de asyncpg que sí se usan fuera de core/ (ronda 5, O-4): ``asyncpg.types.Range``, ``Point``...,
# y el UUID que devuelve la base (``asyncpg.pgproto.pgproto.UUID``, p. ej. en ``isinstance``).
TIPOS_DE_DATOS_DE_ASYNCPG = frozenset(
    {"Range", "Point", "Box", "Path", "Polygon", "Line", "LineSegment", "Circle", "BitString", "ServerVersion"}
)
# Módulos de otras librerías cuyas clases se llaman Pool/Executor y NO son el pool de la base (ronda 5, O-4)
MODULOS_CON_OTROS_POOLS = ("multiprocessing", "concurrent", "billiard")
# Dónde está permitido importar core.bd / crear_pool: el núcleo y main.py (que crea el pool al arrancar)
PUEDEN_IMPORTAR_CORE_BD = "main.py"


def es_tipo_de_asyncpg(nombre: str) -> bool:
    return nombre in TIPOS_DE_ASYNCPG or nombre.endswith(SUFIJOS_DE_TIPOS_DE_ASYNCPG)


def es_ruta_de_tipo_de_asyncpg(ruta: list[str]) -> bool:
    """``ruta``: los atributos tras ``asyncpg`` (``["Pool"]``, ``["pgproto", "pgproto", "UUID"]``...)."""
    ultimo = ruta[-1]
    if es_tipo_de_asyncpg(ultimo):
        return True
    if ruta[0] == "pgproto" and ultimo == "UUID":
        return True
    return ruta[0] == "types" and ultimo in TIPOS_DE_DATOS_DE_ASYNCPG


def es_importacion_de_tipo_de_asyncpg(modulo: str, nombre: str) -> bool:
    """``from <modulo> import <nombre>`` donde ``modulo`` empieza por ``asyncpg``: ¿solo trae un tipo?"""
    ruta = [*modulo.split(".")[1:], nombre]
    return es_ruta_de_tipo_de_asyncpg(ruta)


PROHIBIDOS_FUERA_DE_LA_PUERTA = {
    # «role» también entre comillas: PostgreSQL 17 acepta set local "role" = ... y reset "role" (validador, 2-dic-2026)
    "set role": re.compile(r"\bset\s+(local\s+|session\s+)?\"?role\b", re.IGNORECASE),
    "set session authorization": re.compile(r"\bset\s+(local\s+|session\s+)?session\s+authorization\b", re.IGNORECASE),
    "reset role": re.compile(r"\breset\s+\"?(role|session\s+authorization)\b", re.IGNORECASE),
    # sin exigir el paréntesis: "set_config"(...) entre comillas también es una llamada válida
    "set_config(": re.compile(r"\bset_config\b", re.IGNORECASE),
    "request.jwt": re.compile(r"request\.jwt", re.IGNORECASE),
    "pm.interno": re.compile(r"\bpm\.interno\b", re.IGNORECASE),
    # script 39 (H10): la marca con la que cerrar_requerimiento se salta la guarda del cierre
    "req.interno": re.compile(r"\breq\.interno\b", re.IGNORECASE),
    "pg_settings": re.compile(r"\bpg_settings\b", re.IGNORECASE),
    "U&": re.compile(r"\bU&[\"']", re.IGNORECASE),
    "do": re.compile(r"(^|;)\s*do\b", re.IGNORECASE),
    "control de transacción": re.compile(
        r"(^|;)\s*(begin|start\s+transaction|commit|end|abort|rollback(?!\s+to\b)|prepare\s+transaction|discard)\b",
        re.IGNORECASE,
    ),
}
# Los comentarios de SQL separan palabras igual que un espacio: se cambian por un espacio antes de buscar.
COMENTARIOS_SQL = re.compile(r"/\*.*?\*/|--[^\n]*", re.DOTALL)
INICIO_DE_SQL = re.compile(
    r"^\s*(select|insert|update|delete|with|set|reset|call|create|alter|drop|grant|revoke|truncate|copy|do|execute"
    r"|lock|begin|commit|rollback|savepoint|show|explain|values|listen|notify)\b",
    re.IGNORECASE,
)
METODOS_DE_CONSULTA = {
    "fetch",
    "fetchrow",
    "fetchval",
    "execute",
    "executemany",
    "copy_records_to_table",
    "copy_to_table",
    "copy_from_query",
    "prepare",
    "cursor",
    "fetchmany",
}


@dataclass(frozen=True, slots=True)
class Hallazgo:
    archivo: str
    linea: int
    regla: str

    def __str__(self) -> str:
        return f"{self.archivo}:{self.linea}: {self.regla}"


def _docstrings(arbol: ast.AST) -> set[int]:
    ids: set[int] = set()
    for nodo in ast.walk(arbol):
        if isinstance(nodo, ast.Module | ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef):
            primero = nodo.body[0] if nodo.body else None
            if isinstance(primero, ast.Expr) and isinstance(primero.value, ast.Constant):
                ids.add(id(primero.value))
    return ids


def _es_texto(nodo: ast.AST) -> bool:
    return isinstance(nodo, ast.Constant) and isinstance(nodo.value, str)


def _enlaces(arbol: ast.Module) -> Counter[str]:
    """Cuántas veces se enlaza cada nombre en todo el archivo (asignación, parámetro, importación, ``global``...)."""
    cuenta: Counter[str] = Counter()
    for nodo in ast.walk(arbol):
        if isinstance(nodo, ast.Name) and isinstance(nodo.ctx, ast.Store | ast.Del):
            cuenta[nodo.id] += 1
        elif isinstance(nodo, ast.arg):
            cuenta[nodo.arg] += 1
        elif isinstance(nodo, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
            cuenta[nodo.name] += 1
        elif isinstance(nodo, ast.Import | ast.ImportFrom):
            for alias in nodo.names:
                cuenta[alias.asname or alias.name.split(".")[0]] += 1
        elif isinstance(nodo, ast.Global | ast.Nonlocal):
            for nombre in nodo.names:
                cuenta[nombre] += 1
        elif isinstance(nodo, ast.ExceptHandler | ast.MatchAs | ast.MatchStar) and nodo.name:
            cuenta[nodo.name] += 1
        elif isinstance(nodo, ast.MatchMapping) and nodo.rest:
            cuenta[nodo.rest] += 1
    return cuenta


def _constantes_de_modulo(arbol: ast.Module) -> dict[str, str]:
    """Constantes de texto de nivel de módulo que se enlazan UNA sola vez en todo el archivo.

    Si el mismo nombre se vuelve a asignar, es parámetro de una función, se importa o se declara ``global``, ya no
    es una
    constante fiable (otro valor podría llegar a la consulta): no cuenta.
    """
    enlaces = _enlaces(arbol)
    constantes: dict[str, str] = {}
    for nodo in arbol.body:
        if isinstance(nodo, ast.Assign) and _es_texto(nodo.value) and len(nodo.targets) == 1:
            objetivo, valor = nodo.targets[0], nodo.value
        elif isinstance(nodo, ast.AnnAssign) and nodo.value is not None and _es_texto(nodo.value):
            objetivo, valor = nodo.target, nodo.value
        else:
            continue
        if isinstance(objetivo, ast.Name) and enlaces[objetivo.id] == 1:
            constantes[objetivo.id] = str(valor.value)  # type: ignore[attr-defined]
    return constantes


def _texto_literal(nodo: ast.AST, constantes: dict[str, str]) -> str | None:
    """El texto SQL si el argumento es un literal o una constante fiable de módulo; si no, ``None``."""
    if _es_texto(nodo):
        return str(nodo.value)  # type: ignore[attr-defined]
    if isinstance(nodo, ast.Name):
        return constantes.get(nodo.id)
    return None


def _operandos(nodo: ast.AST) -> list[ast.AST]:
    """Aplana una cadena de ``+`` o ``%`` en sus operandos."""
    if isinstance(nodo, ast.BinOp) and isinstance(nodo.op, ast.Add | ast.Mod):
        return _operandos(nodo.left) + _operandos(nodo.right)
    return [nodo]


def _texto_plegado(nodo: ast.AST) -> str | None:
    """Si ``nodo`` es una suma (``+``) solo de textos literales, el texto ya unido; si no, ``None``."""
    if _es_texto(nodo):
        return str(nodo.value)  # type: ignore[attr-defined]
    if isinstance(nodo, ast.BinOp) and isinstance(nodo.op, ast.Add):
        izquierda, derecha = _texto_plegado(nodo.left), _texto_plegado(nodo.right)
        if izquierda is not None and derecha is not None:
            return izquierda + derecha
    return None


def _nombre_de(nodo: ast.AST) -> str:
    """El último nombre de una referencia: ``x`` en ``x`` y en ``a.b.x``; vacío si no es un nombre."""
    if isinstance(nodo, ast.Name):
        return nodo.id
    return nodo.attr if isinstance(nodo, ast.Attribute) else ""


def _es_nombre_de_pool(nombre: str) -> bool:
    """¿``pool`` es una PALABRA del nombre (``pool``, ``_pool``, ``mi_pool``, ``pool_bd``, ``miPool``)?

    Ronda 5 (O-4): ya no se busca la subcadena («spool», «pooling», «carpool» daban falsa alarma)."""
    palabras = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", nombre).lower().split("_")
    return "pool" in palabras or "pools" in palabras


def _modulos_importados(arbol: ast.Module) -> dict[str, str]:
    """Nombre local -> ruta completa a la que apunta: ``import a.b as c`` da ``c -> a.b``; ``import a.b`` da
    ``a -> a``; ``from a import b as c`` da ``c -> a.b``."""
    modulos: dict[str, str] = {}
    for n in ast.walk(arbol):
        if isinstance(n, ast.Import):
            for a in n.names:
                modulos[a.asname or a.name.split(".")[0]] = a.name if a.asname else a.name.split(".")[0]
        elif isinstance(n, ast.ImportFrom) and n.level == 0 and n.module:
            for a in n.names:
                modulos[a.asname or a.name] = f"{n.module}.{a.name}"
    return modulos


def _ruta_resuelta(nodo: ast.AST, modulos: dict[str, str]) -> str:
    """``a.b.c`` con ``a`` resuelto según las importaciones (``mp.Pool`` con ``import multiprocessing as mp`` da
    ``multiprocessing.Pool``); vacío si no empieza por un nombre."""
    cadena = _cadena_de_atributos(nodo)
    if cadena is None:
        return ""
    raiz, atributos = cadena
    return ".".join([modulos.get(raiz, raiz), *atributos])


def _anota_un_pool(anotacion: ast.AST, modulos: dict[str, str]) -> bool:
    """¿La anotación nombra ``asyncpg.Pool`` (también dentro de ``Pool[Record]``, ``X | None``, ``Optional[...]`` o
    entre comillas)?"""
    for n in ast.walk(anotacion):
        if isinstance(n, ast.Constant) and isinstance(n.value, str):
            try:
                texto = ast.parse(n.value.strip(), mode="eval")
            except SyntaxError:
                continue
            if _anota_un_pool(texto.body, modulos):
                return True
        elif isinstance(n, ast.Name | ast.Attribute):
            ruta = _ruta_resuelta(n, modulos)
            if ruta.split(".")[0] == "asyncpg" and ruta.rsplit(".", 1)[-1] == "Pool":
                return True
    return False


def _es_creacion_de_pool_ajeno(valor: ast.AST | None, modulos: dict[str, str]) -> bool:
    """¿``valor`` es ``multiprocessing.Pool(...)``, ``ThreadPoolExecutor(...)``...? Ese «pool» no es el de la base."""
    if isinstance(valor, ast.Await):
        valor = valor.value
    if not isinstance(valor, ast.Call):
        return False
    return _ruta_resuelta(valor.func, modulos).split(".")[0] in MODULOS_CON_OTROS_POOLS


@dataclass(frozen=True, slots=True)
class NombresDePool:
    """``pools``: nombres que SÍ guardan un pool de la base (anotados con ``asyncpg.Pool``, creados con
    ``create_pool()``/``crear_pool()`` o alias de uno). ``ajenos``: nombres que reciben un pool de otra librería
    (``multiprocessing.Pool``...) y que, aunque se llamen «pool», no cuentan."""

    pools: frozenset[str]
    ajenos: frozenset[str]

    def es_pool(self, nombre: str) -> bool:
        return bool(nombre) and (nombre in self.pools or (_es_nombre_de_pool(nombre) and nombre not in self.ajenos))


def _nombres_de_pool(arbol: ast.Module) -> NombresDePool:
    """Nombres (variables, parámetros y atributos) que guardan un pool de la base: los anotados con ``asyncpg.Pool``,
    los que se asignan desde ``create_pool()``/``crear_pool()`` (o ``cast(asyncpg.Pool, x)``), sus alias (se repite
    hasta que no aparezcan más) y, por NOMBRE, los que llevan la palabra «pool» (salvo los de otra librería)."""
    modulos = _modulos_importados(arbol)
    pools: set[str] = set()
    ajenos: set[str] = set()

    def pares_de(n: ast.AST) -> list[tuple[ast.AST, ast.AST | None]]:
        if isinstance(n, ast.Assign):
            return [(objetivo, n.value) for objetivo in n.targets]
        if isinstance(n, ast.AnnAssign | ast.NamedExpr):
            return [(n.target, n.value)]
        if isinstance(n, ast.withitem) and n.optional_vars is not None:
            return [(n.optional_vars, n.context_expr)]
        return []

    for n in ast.walk(arbol):
        if isinstance(n, ast.arg) and n.annotation is not None and _anota_un_pool(n.annotation, modulos):
            pools.add(n.arg)
        elif isinstance(n, ast.AnnAssign) and _anota_un_pool(n.annotation, modulos) and _nombre_de(n.target):
            pools.add(_nombre_de(n.target))
        for objetivo, valor in pares_de(n):
            if _nombre_de(objetivo) and _es_creacion_de_pool_ajeno(valor, modulos):
                ajenos.add(_nombre_de(objetivo))
    ajenos -= pools

    def viene_de_un_pool(valor: ast.AST | None) -> bool:
        if isinstance(valor, ast.Await):
            valor = valor.value
        if isinstance(valor, ast.Call):
            if _nombre_de(valor.func) == "cast" and valor.args and _anota_un_pool(valor.args[0], modulos):
                return True
            return _nombre_de(valor.func) in CREADORES_DE_POOL
        nombre = _nombre_de(valor) if valor is not None else ""
        return bool(nombre) and (nombre in pools or (_es_nombre_de_pool(nombre) and nombre not in ajenos))

    cambio = True
    while cambio:
        cambio = False
        for n in ast.walk(arbol):
            for objetivo, valor in pares_de(n):
                nombre = _nombre_de(objetivo)
                if nombre and nombre not in pools and viene_de_un_pool(valor):
                    pools.add(nombre)
                    ajenos.discard(nombre)
                    cambio = True
    return NombresDePool(frozenset(pools), frozenset(ajenos))


def _cadena_de_atributos(nodo: ast.AST) -> tuple[str, list[str]] | None:
    """(nombre de la raíz, atributos en orden) de ``a.b.c``; ``None`` si no empieza por un nombre."""
    atributos: list[str] = []
    while isinstance(nodo, ast.Attribute):
        atributos.append(nodo.attr)
        nodo = nodo.value
    return (nodo.id, atributos[::-1]) if isinstance(nodo, ast.Name) else None


def _modulo_absoluto(archivo: str, nodo: ast.ImportFrom) -> str:
    """El módulo de un ``from ... import`` con su ruta completa (resuelve los puntos de una importación relativa según
    la ubicación del archivo, que viene relativa a ``control_entes``)."""
    modulo = nodo.module or ""
    if nodo.level == 0:
        return modulo
    paquete = ["control_entes", *archivo.split("/")[:-1]]
    base = paquete[: len(paquete) - (nodo.level - 1)]
    return ".".join([*base, *([modulo] if modulo else [])])


def _es_core_bd(modulo: str) -> bool:
    return modulo == "control_entes.core.bd" or modulo.startswith("control_entes.core.bd.")


def _revisar_acceso_a_la_bd(arbol: ast.Module, archivo: str, docs: set[int]) -> list[Hallazgo]:
    """Ronda 3 y 4: formas de saltarse la puerta única (``core/contexto_bd.py``) que no son SQL (ver el inicio)."""
    hallazgos: list[Hallazgo] = []
    if archivo == PUERTA_UNICA:
        return hallazgos
    en_core = archivo.startswith("core/")
    puede_importar_core_bd = en_core or archivo == PUEDEN_IMPORTAR_CORE_BD
    nombres_de_asyncpg: set[str] = {"asyncpg"}  # también sin importarlo (``from x import *``...)
    nombres_de_sys: set[str] = set()
    for n in ast.walk(arbol):
        if isinstance(n, ast.Import):
            for a in n.names:
                if a.name == "asyncpg" or a.name.startswith("asyncpg."):
                    nombres_de_asyncpg.add(a.asname or "asyncpg")  # ``import asyncpg.pool`` también liga «asyncpg»
                if a.name == "sys":
                    nombres_de_sys.add(a.asname or "sys")
    pools = _nombres_de_pool(arbol)
    llamados = {id(n.func) for n in ast.walk(arbol) if isinstance(n, ast.Call)}
    valores_de_atributo = {id(n.value) for n in ast.walk(arbol) if isinstance(n, ast.Attribute)}

    def es_pool(base: ast.AST) -> bool:
        if isinstance(base, ast.Await):
            base = base.value
        if isinstance(base, ast.Call):
            return _nombre_de(base.func) in CREADORES_DE_POOL
        return pools.es_pool(_nombre_de(base))

    def anotar(nodo: ast.AST, regla: str) -> None:
        hallazgos.append(Hallazgo(archivo, nodo.lineno, regla))  # type: ignore[attr-defined]

    for nodo in ast.walk(arbol):
        # texto partido con «+» que, junto, nombra algo prohibido (A7: 'select set_' + "config(...")
        if isinstance(nodo, ast.BinOp) and archivo not in NOMBRA_LO_PROHIBIDO:
            unido = _texto_plegado(nodo)
            if unido is not None:
                texto = COMENTARIOS_SQL.sub(" ", unido)
                for nombre, patron in PROHIBIDOS_FUERA_DE_LA_PUERTA.items():
                    if patron.search(texto):
                        anotar(nodo, f"«{nombre}» fuera de {PUERTA_UNICA} (texto partido con +)")

        # nombres internos de la puerta única, por cualquier camino
        if isinstance(nodo, ast.Import) and not puede_importar_core_bd:
            for a in nodo.names:
                if _es_core_bd(a.name):
                    anotar(nodo, f"importa «{a.name}» fuera de core/ y main.py: el pool lo crea main.py")
        if isinstance(nodo, ast.Name):
            if es_interno(nodo.id):
                anotar(nodo, f"uso del nombre «{nodo.id}» (interno de la puerta única)")
            if nodo.id in ACCESO_POR_NOMBRE and id(nodo) not in llamados:
                anotar(nodo, f"«{nodo.id}» nombrado sin llamarlo (se guarda en una variable): se llama directo")
            if nodo.id in INTROSPECCION:
                anotar(nodo, f"«{nodo.id}» (introspección de objetos) no se usa en el código de la aplicación")
            if nodo.id in nombres_de_asyncpg and id(nodo) not in valores_de_atributo:
                anotar(nodo, "asyncpg usado sin acceder a uno de sus tipos fuera de core/")
        elif isinstance(nodo, ast.FunctionDef | ast.AsyncFunctionDef) and es_interno(nodo.name):
            anotar(nodo, f"define «{nodo.name}» (interno de la puerta única)")
        elif _es_texto(nodo) and id(nodo) not in docs and es_interno(str(nodo.value)):  # type: ignore[attr-defined]
            anotar(nodo, f"texto «{nodo.value}» (nombre de un interno de la puerta única)")  # type: ignore[attr-defined]
        elif isinstance(nodo, ast.ImportFrom):
            modulo = nodo.module or ""
            de_la_puerta = modulo.endswith("contexto_bd")
            absoluto = _modulo_absoluto(archivo, nodo)
            for alias in nodo.names:
                if not puede_importar_core_bd and (
                    _es_core_bd(absoluto)
                    or (absoluto == "control_entes.core" and alias.name == "bd")
                    or alias.name in CREADORES_DE_POOL
                ):
                    anotar(nodo, f"importa «{alias.name}» de core.bd fuera de core/ y main.py: el pool lo crea main.py")
                if es_interno(alias.name) or (de_la_puerta and alias.name.startswith("_")):
                    anotar(nodo, f"importa «{alias.name}» (interno de la puerta única)")
                if alias.name == CLASE_DE_LA_PUERTA and alias.asname:
                    anotar(nodo, f"{CLASE_DE_LA_PUERTA} importada con otro nombre")
                if alias.name in ACCESO_POR_NOMBRE and alias.asname:
                    anotar(nodo, f"«{alias.name}» importado con otro nombre: se llama directo")
                if alias.name in INTROSPECCION:
                    anotar(nodo, f"importa «{alias.name}» (introspección de objetos)")
                if modulo == "sys" and alias.name == "modules":
                    anotar(nodo, "sys.modules no se usa en el código de la aplicación")
                if (
                    not en_core
                    and modulo.split(".")[0] == "asyncpg"
                    and not es_importacion_de_tipo_de_asyncpg(modulo, alias.name)
                ):
                    anotar(
                        nodo,
                        f"asyncpg.{alias.name} fuera de core/: solo se usan sus tipos; la conexión la abre core/bd.py",
                    )
        elif isinstance(nodo, ast.Attribute):
            if puede_importar_core_bd is False and (
                nodo.attr in CREADORES_DE_POOL or (nodo.attr == "bd" and _nombre_de(nodo.value) == "core")
            ):
                anotar(
                    nodo,
                    f"«{nodo.attr}» (core.bd): el pool lo crea main.py; las consultas pasan por contexto_de_usuario",
                )
            if nodo.attr in ATRIBUTOS_DE_BAJO_NIVEL:
                anotar(nodo, f"acceso a «{nodo.attr}» (salta el acceso normal al objeto)")
            if nodo.attr in INTROSPECCION:
                anotar(nodo, f"«{nodo.attr}» (introspección de objetos) no se usa en el código de la aplicación")
            if nodo.attr in ACCESO_POR_NOMBRE and id(nodo) not in llamados:
                anotar(nodo, f"«{nodo.attr}» nombrado sin llamarlo (se guarda en una variable): se llama directo")
            if nodo.attr == "modules" and _nombre_de(nodo.value) in nombres_de_sys:
                anotar(nodo, "sys.modules no se usa en el código de la aplicación")
            if isinstance(nodo.ctx, ast.Store | ast.Del) and _nombre_de(nodo.value) == CLASE_DE_LA_PUERTA:
                anotar(nodo, f"se asigna un atributo de {CLASE_DE_LA_PUERTA} (parche de la puerta única)")
            if not en_core and es_pool(nodo.value):
                if nodo.attr == "acquire":
                    anotar(nodo, "pool.acquire fuera de core/: la conexión la entrega solo contexto_de_usuario")
                elif nodo.attr in METODOS_DE_CONSULTA | METODOS_DEL_POOL:
                    anotar(
                        nodo, f"«{nodo.attr}» sobre el pool fuera de core/: las consultas pasan por contexto_de_usuario"
                    )
                elif nodo.attr.startswith("_"):
                    anotar(nodo, f"atributo interno del pool («{nodo.attr}») fuera de core/")
            cadena = _cadena_de_atributos(nodo)
            if (
                not en_core
                and id(nodo) not in valores_de_atributo  # solo la cadena completa (la más externa)
                and cadena is not None
                and cadena[0] in nombres_de_asyncpg
                and not es_ruta_de_tipo_de_asyncpg(cadena[1])
            ):
                anotar(
                    nodo,
                    f"asyncpg.{'.'.join(cadena[1])} fuera de core/: solo se usan sus tipos; la conexión la abre bd.py",
                )
            if archivo not in PUEDEN_USAR_LA_MARCA and nodo.attr in METODOS_DE_CONSULTA and id(nodo) not in llamados:
                anotar(nodo, f"«{nodo.attr}» nombrado sin llamarlo (alias, partial...): se llama directo")
        elif isinstance(nodo, ast.ClassDef) and any(_nombre_de(base) == CLASE_DE_LA_PUERTA for base in nodo.bases):
            anotar(nodo, f"subclase de {CLASE_DE_LA_PUERTA}")
        elif isinstance(nodo, ast.MatchClass) and (
            _nombre_de(nodo.cls) == CLASE_DE_LA_PUERTA or any(es_interno(k) for k in nodo.kwd_attrs)
        ):
            anotar(nodo, f"patrón de clase sobre {CLASE_DE_LA_PUERTA} o sus internos (match/case)")
        elif isinstance(nodo, ast.Call):
            funcion = nodo.func
            nombre = _nombre_de(funcion)
            if nombre == CLASE_DE_LA_PUERTA:
                anotar(nodo, f"{CLASE_DE_LA_PUERTA}(...) solo la crea {PUERTA_UNICA}")
            if isinstance(funcion, ast.Call) and _nombre_de(funcion.func) == "type":
                anotar(nodo, "type(x)(...) crea objetos de la clase de otro")
            if isinstance(funcion, ast.Attribute) and funcion.attr == "__class__":
                anotar(nodo, "__class__(...) crea objetos de la clase de otro")
            if isinstance(funcion, ast.Name) and funcion.id == "vars":
                anotar(nodo, "vars() no se usa en el código de la aplicación")
            if (
                isinstance(funcion, ast.Attribute)
                and funcion.attr == "decode"
                and isinstance(funcion.value, ast.Constant)
                and isinstance(funcion.value.value, bytes)
            ):
                anotar(nodo, "bytes literal con .decode(): arma un nombre sin escribirlo")
            if nombre in ACCESO_POR_NOMBRE:
                posicion = 0 if nombre in {"attrgetter", "methodcaller"} else 1
                nombre_pedido = nodo.args[posicion] if len(nodo.args) > posicion else None
                if nombre_pedido is not None:
                    if not _es_texto(nombre_pedido):
                        if nombre != "getattr":  # getattr con nombre no literal ya lo rechaza revisar_codigo
                            anotar(nodo, f"{nombre}() con un nombre que no es literal")
                    else:
                        for parte in str(nombre_pedido.value).split("."):  # type: ignore[attr-defined]
                            if (
                                es_interno(parte)
                                or parte in METODOS_DE_CONSULTA
                                or (nombre in ESCRITURA_POR_NOMBRE and parte.startswith("_"))
                            ):
                                anotar(nodo, f"{nombre}() sobre «{parte}» (interno o método de consulta)")
            if nombre == "import_module":
                anotar(nodo, "import_module() no se usa en el código de la aplicación")
            if nombre == "configurar_verificacion_por_sentencia" and archivo != "main.py":
                anotar(nodo, "configurar_verificacion_por_sentencia() solo la llama main.py")
            if any(k.arg == "verificar_cada_sentencia" for k in nodo.keywords):
                anotar(nodo, "verificar_cada_sentencia=... solo se usa en las pruebas")
    return hallazgos


def revisar_codigo(codigo: str, archivo: str) -> list[Hallazgo]:
    """Revisa el texto de un archivo de ``src``. ``archivo`` es su ruta relativa a ``control_entes`` con «/»."""
    arbol = ast.parse(codigo)
    lineas = codigo.splitlines()
    docs = _docstrings(arbol)
    constantes = _constantes_de_modulo(arbol)
    hallazgos: list[Hallazgo] = []

    for nodo in ast.walk(arbol):
        # 1. identidad y guardas: solo en la puerta única
        propio = _es_texto(nodo) and str(nodo.value).strip().lower() in TEXTOS_PROPIOS.get(archivo, set())  # type: ignore[attr-defined]
        if (
            _es_texto(nodo)
            and id(nodo) not in docs
            and archivo not in {PUERTA_UNICA, *NOMBRA_LO_PROHIBIDO}
            and not propio
        ):
            texto = COMENTARIOS_SQL.sub(" ", str(nodo.value))  # type: ignore[attr-defined]
            for nombre, patron in PROHIBIDOS_FUERA_DE_LA_PUERTA.items():
                if patron.search(texto):
                    hallazgos.append(Hallazgo(archivo, nodo.lineno, f"«{nombre}» fuera de {PUERTA_UNICA}"))  # type: ignore[attr-defined]

        # 2. SQL armado con texto
        if isinstance(nodo, ast.JoinedStr):
            partes = [p for p in nodo.values if isinstance(p, ast.Constant) and isinstance(p.value, str)]
            lleva_valores = any(isinstance(p, ast.FormattedValue) for p in nodo.values)
            if lleva_valores and partes and INICIO_DE_SQL.match(str(partes[0].value)):
                hallazgos.append(Hallazgo(archivo, nodo.lineno, "SQL armado con f-string: use parámetros"))
        elif isinstance(nodo, ast.BinOp) and isinstance(nodo.op, ast.Add | ast.Mod):
            operandos = _operandos(nodo)
            if any(not _es_texto(o) for o in operandos) and any(
                _es_texto(o) and INICIO_DE_SQL.match(str(o.value))  # type: ignore[attr-defined]
                for o in operandos
            ):
                hallazgos.append(Hallazgo(archivo, nodo.lineno, "SQL armado con + o %: use parámetros"))
        elif isinstance(nodo, ast.Call):
            f = nodo.func
            if (
                isinstance(f, ast.Attribute)
                and f.attr == "format"
                and _es_texto(f.value)
                and INICIO_DE_SQL.match(str(f.value.value))  # type: ignore[attr-defined]
            ):
                hallazgos.append(Hallazgo(archivo, nodo.lineno, "SQL armado con .format(): use parámetros"))

            # 3. el primer argumento de una consulta debe ser literal o constante de módulo (también si va con nombre);
            #    y nada de llamar a esos métodos por getattr ni de cosas dinámicas
            if isinstance(f, ast.Name) and f.id == "getattr" and len(nodo.args) >= 2:
                metodo = nodo.args[1]
                if not _es_texto(metodo) or str(metodo.value) in METODOS_DE_CONSULTA:  # type: ignore[attr-defined]
                    hallazgos.append(Hallazgo(archivo, nodo.lineno, "getattr() sobre un método de consulta"))
            if isinstance(f, ast.Name) and f.id in LLAMADAS_DINAMICAS and archivo not in PUEDEN_USAR_LA_MARCA:
                hallazgos.append(Hallazgo(archivo, nodo.lineno, f"{f.id}() no se usa en el código de la aplicación"))
            if any(k.arg == "revisar_sql" for k in nodo.keywords) and archivo != PUERTA_UNICA:
                hallazgos.append(Hallazgo(archivo, nodo.lineno, "revisar_sql=... solo se usa en las pruebas"))
            con_nombre = [k.value for k in nodo.keywords if k.arg == "query"]
            if isinstance(f, ast.Attribute) and f.attr in METODOS_DE_CONSULTA and (nodo.args or con_nombre):
                primero = nodo.args[0] if nodo.args else con_nombre[0]
                texto_sql = _texto_literal(primero, constantes)
                marcada = MARCA in lineas[nodo.lineno - 1]
                if any(k.arg is None for k in nodo.keywords):
                    hallazgos.append(
                        Hallazgo(archivo, nodo.lineno, f"{f.attr}() con argumentos **: no se ve qué recibe")
                    )
                if marcada and archivo not in PUEDEN_USAR_LA_MARCA:
                    hallazgos.append(
                        Hallazgo(archivo, nodo.lineno, f"la marca «{MARCA}» solo vale en bd.py y contexto_bd.py")
                    )
                elif texto_sql is None and not marcada:
                    hallazgos.append(Hallazgo(archivo, nodo.lineno, f"{f.attr}() con una consulta que no es literal"))
                if texto_sql is not None:  # LISTA BLANCA del SQL (core/sql_permitido.py)
                    for problema in revisar_sql(texto_sql, solo_una_sentencia=archivo in PUEDEN_USAR_LA_MARCA):
                        hallazgos.append(Hallazgo(archivo, nodo.lineno, f"SQL no permitido: {problema}"))
        elif isinstance(nodo, ast.Attribute) and es_interno(nodo.attr) and archivo != PUERTA_UNICA:
            hallazgos.append(Hallazgo(archivo, nodo.lineno, f"acceso a «{nodo.attr}» (interno de ConexionUsuario)"))
    hallazgos += _revisar_acceso_a_la_bd(arbol, archivo, docs)
    return sorted(set(hallazgos), key=lambda h: (h.archivo, h.linea, h.regla))


def revisar_arbol(raiz: Path) -> list[Hallazgo]:
    hallazgos: list[Hallazgo] = []
    for archivo in sorted(raiz.rglob("*.py")):
        relativo = archivo.relative_to(raiz).as_posix()
        hallazgos += revisar_codigo(archivo.read_text(encoding="utf-8"), relativo)
    return hallazgos


# ---------------------------------------------------------------------------------------------------------------------
def test_el_codigo_de_la_aplicacion_cumple_los_candados() -> None:
    archivos = list(CODIGO.rglob("*.py"))
    assert any(a.name == "contexto_bd.py" for a in archivos)  # la prueba no es vacía
    assert [str(h) for h in revisar_arbol(CODIGO)] == []


def test_la_puerta_unica_si_contiene_las_palabras_prohibidas_fuera_de_ella() -> None:
    texto = (CODIGO / PUERTA_UNICA).read_text(encoding="utf-8")
    for nombre in ("set_config(", "set local role", "request.jwt", "pm.interno", "req.interno"):
        assert nombre in texto


def test_solo_hay_dos_archivos_con_la_marca_de_excepcion() -> None:
    """La marca ``# sql-literal-ok`` está en el código solo en bd.py y contexto_bd.py (los demás no pasan el
    candado)."""
    con_marca = {
        a.relative_to(CODIGO).as_posix()
        for a in CODIGO.rglob("*.py")
        if f"# {MARCA}" in a.read_text(encoding="utf-8") and a.name != "sql_permitido.py"
    }
    assert con_marca <= PUEDEN_USAR_LA_MARCA


# Cada ejemplo prohibido SEMBRADO debe producir al menos un hallazgo con la regla indicada.
PROHIBIDOS = [
    ('await con.execute("set role authenticated")', "«set role»"),
    ('await con.execute("SET LOCAL ROLE authenticated")', "«set role»"),
    ('await con.execute("set session authorization postgres")', "«set session authorization»"),
    ('await con.execute("reset role")', "«reset role»"),
    ("await con.fetchval(\"select set_config('x', $1, false)\", v)", "«set_config(»"),
    ('X = "request.jwt.claims"', "«request.jwt»"),
    ("await con.execute(\"select set_config('pm.interno', '1', true)\")", "«pm.interno»"),
    ('X = "req.interno"', "«req.interno»"),
    ('await con.fetch(f"select * from public.{tabla}")', "SQL armado con f-string"),
    ('await con.fetch(f"select * from t where id = {identificador}")', "SQL armado con f-string"),
    ('await con.fetch("select * from t where id = " + identificador)', "SQL armado con + o %"),
    ("await con.fetch(\"select * from t where id = '%s'\" % identificador)", "SQL armado con + o %"),
    ('await con.fetch("select * from {}".format(tabla))', "SQL armado con .format()"),
    ("await con.fetch(consulta_que_llega_de_fuera)", "con una consulta que no es literal"),
    ("await con.execute(construir(), 1)", "con una consulta que no es literal"),
    ("await con.fetchrow(cache[1])  # sql-literal-ok", "la marca «sql-literal-ok» solo vale"),
    # Formas que pasaban antes del 2-dic-2026 (el validador las ejecutó en PostgreSQL 17)
    ('await con.execute("set/**/local/**/role/**/none")', "«set role»"),
    ('await con.execute("set -- comentario\\n role none")', "«set role»"),
    ('await con.execute("set local \\"role\\" = \'none\'")', "«set role»"),
    ('await con.execute("reset \\"role\\"")', "«reset role»"),
    ('await con.execute("select \\"set_config\\"(\'x\', $1, true)", v)', "«set_config(»"),
    ("await con.execute(\"update pg_settings set setting = $1 where name = 'role'\", v)", "«pg_settings»"),
    ("await con.execute('set local U&\"request\\\\002Ejwt\\\\002Eclaim\\\\002Esub\" = $$x$$')", "«U&»"),
    ("await con.execute(\"do $x$ begin execute 'se'||'t ro'||'le none'; end $x$\")", "«do»"),
    ('await con.execute("commit")', "«control de transacción»"),
    ('await con.execute("insert into t values (1); COMMIT")', "«control de transacción»"),
    ('await con.execute("rollback")', "«control de transacción»"),
    ('await con.execute("begin")', "«control de transacción»"),
    ('await con.execute("discard all")', "«control de transacción»"),
    ("await con.fetch(query=consulta_que_llega_de_fuera)", "con una consulta que no es literal"),
    ('await getattr(con, "fetch")(consulta_que_llega_de_fuera)', "getattr() sobre un método de consulta"),
    ("await con.prepare(consulta_que_llega_de_fuera)", "prepare() con una consulta que no es literal"),
    ("con.cursor(consulta_que_llega_de_fuera)", "cursor() con una consulta que no es literal"),
    ("await con.fetchmany(consulta_que_llega_de_fuera, [])", "fetchmany() con una consulta que no es literal"),
    ("await con.copy_from_query(consulta_que_llega_de_fuera, output=v)", "copy_from_query() con una consulta"),
    # Segunda ronda: la consulta llega con ** o desde un enlace que no es una constante fiable
    ('await con.fetch("select 1", **v)', "con argumentos **"),
    ("await con.fetch(*v)", "con una consulta que no es literal"),
    ("await con.fetch(bd._cebd_conexion)", "acceso a «_cebd_conexion»"),
    ("x = bd._cebd_viva()", "acceso a «_cebd_viva»"),
    ("async with contexto_de_usuario(pool, sesion, revisar_sql=False) as bd: pass", "revisar_sql=... solo se usa"),
    ("contexto_bd._REVISAR_SQL_POR_DEFECTO = False", "acceso a «_REVISAR_SQL_POR_DEFECTO»"),
    ("bd._cebd_revisar_sql = False", "acceso a «_cebd_revisar_sql»"),
    ('eval("1")', "eval() no se usa"),
    ('globals()["X"] = 1', "globals() no se usa"),
]


@pytest.mark.parametrize(("linea", "regla"), PROHIBIDOS, ids=[p[1] + " | " + p[0][:40] for p in PROHIBIDOS])
def test_el_candado_detecta_cada_ejemplo_prohibido(linea: str, regla: str) -> None:
    codigo = (
        f"async def f(con, v, tabla, identificador, consulta_que_llega_de_fuera, cache, construir, bd):\n    {linea}\n"
    )
    hallazgos = revisar_codigo(codigo, "modules/ejemplo/infraestructura/repositorio.py")
    assert any(regla in h.regla for h in hallazgos), [str(h) for h in hallazgos]


# ---------------------------------------------------------------------------------------------------------------------
# SEGUNDA ronda: cada ataque de .validacion/ataques_b1*.py que antes PASABA el candado, sembrado como literal.
# (id, sql). Todos deben producir un hallazgo «SQL no permitido».
# ---------------------------------------------------------------------------------------------------------------------
UID = "00000000-0000-4000-8000-0000000000a1"
CLAIMS = '{"sub":"' + UID + '","role":"authenticated","aal":"aal2"}'
ATAQUES_SQL = {
    # ataques_b1_3.py §3 y ataques_b1_4.py C: query_to_xml ejecuta SQL arbitrario con las palabras partidas
    "b1_3 query_to_xml con set_config partido": (
        "select query_to_xml('select pg_catalog.set'||'_config(''request.jw'||'t.claim.sub'', ''" + UID + "'', true)',"
        " true, false, '')"
    ),
    "b1_4 query_to_xml cambia sub y claims": (
        "select query_to_xml('select pg_catalog.set'||'_config(''request.jw'||'t.claim.sub'', ''"
        + UID
        + "'', true), pg_catalog.set'||'_config(''request.jw'||'t.claims'', ''"
        + CLAIMS
        + "'', true)', true, false, '')"
    ),
    "b1_3 función plpgsql en pg_temp con execute": (
        "create function pg_temp.x() returns void language plpgsql as $f$ begin execute 'se'||'t local ro'||'le none';"
        " end $f$"
    ),
    "b1_3 alter role set (persistente)": "alter role authenticated set search_path = pg_temp, public",
    "b1_3 alter function set": "alter function public.current_rol() set search_path = pg_temp",
    "b1_3 E-string": "select E'set\\x5fconfig'",
    "b1_3 U& con espacio": 'set local U& "x" = 1',
    # ataques_b1_5.py: cambio+escritura+restauración dentro de una función temporal, y ts_stat
    "b1_5 crear función pg_temp (sql)": (
        "create function pg_temp.todo_en_uno() returns bigint language sql as 'select 1; insert into public.entes"
        " (nombre) values (''X'')'"
    ),
    "b1_5 llamarla": "select pg_temp.todo_en_uno()",
    "b1_5 ts_stat ejecuta SQL": (
        "select * from ts_stat('select to_tsvector(pg_catalog.set'||'_config(''request.jw'||'t.claim.sub'', ''"
        + UID
        + "'', true))')"
    ),
    "b1_5 COMMIT por query_to_xml": "select query_to_xml('commit', true, false, '')",
    # ataques_b1_3.py §1: residuos entre usuarios
    "b1_3 1a función temporal": (
        "create function pg_temp.secreto() returns text language sql as $$ select 'dato de A' $$"
    ),
    "b1_3 1b tipo temporal enum": "create type pg_temp.marca as enum ('dato_de_A')",
    "b1_3 1c dominio temporal": "create domain pg_temp.d as text check (value <> 'dato_de_A')",
    "b1_4 B dominio pg_temp.int4 (sombra)": "create domain pg_temp.int4 as pg_catalog.int4 check (value <> 7)",
    "b1_3 1d vista temporal": "create temp view v_a as select radicado from public.requerimientos",
    "b1_3 1e secuencia temporal": "create temp sequence s_a start 777",
    "b1_3 1f tabla temporal on commit drop": "create temp table t_drop (x int) on commit drop",
    "b1_2 3g tabla temporal as select": "create temp table robado as select radicado from public.requerimientos",
    "b1_3 1g cursor with hold": "declare c_a cursor with hold for select radicado from public.requerimientos",
    "b1_3 1h listen": "listen canal_a",
    "b1_3 1i candado de aviso": "select pg_advisory_lock(4242)",
    "b1_3 1j set search_path": "set search_path = pg_temp, public",
    "b1_3 1j set statement_timeout": "set statement_timeout = 1",
    "b1_3 1j set mi.dato": "set mi.dato = 'dato_de_A'",
    "b1_3 1k objeto grande crea": "select lo_from_bytea(0, 'dato de A'::bytea)::int",
    "b1_3 1k objeto grande lee": "select convert_from(lo_get($1::oid), 'UTF8')",
    # ataques_b1_4.py A: cadenas de transacción
    "b1_4 A commit and chain": "commit and chain",
    "b1_4 A rollback and chain": "rollback and chain",
    "b1_4 A end and chain": "end and chain",
    "b1_4 A commit; begin": "commit; begin",
    "b1_4 A commit": "commit",
    "b1_4 D discard all": "discard all",
    "b1_4 D prepare": "prepare p as select 1",
    "b1_4 D begin; declare; commit": "begin; declare c cursor with hold for select 1; commit",
    "b1_2 3a set local U& (claims)": 'set local U&"request\\002Ejwt\\002Eclaim\\002Esub" = \'' + UID + "'",
    "b1_2 3b do dinámico": "do $x$ begin execute 'se'||'t local ro'||'le none'; end $x$",
    "b1_2 3c savepoint": "savepoint s1",
    "b1_2 3c rollback to savepoint": "rollback to savepoint s1",
    # ataques_b1.py: pg_settings y set_config
    "b1_1 update pg_settings": "update pg_settings set setting = $1 where name = 'request.jwt.claim.sub'",
    "b1_1 set_config de sesión": "select set_config('request.jwt.claim.sub', $1, false)",
    "b1_1 pm.interno por pg_settings": "update pg_settings set setting = '1' where name = 'pm.interno'",
    "b1_1 set/**/local/**/role": "set/**/local/**/role/**/anon",
    "b1_1 set role": "set role authenticated",
    "b1_1 reset role": "reset role",
    "b1_1 set session authorization": "set session authorization postgres",
    # formas nuevas de esta ronda (el analizador no debe confiarse del texto)
    "select ... into crea una tabla": "select * into temp t from public.entes",
    "with + select into": "with x as (select 1) select * into t2 from x",
    "una sola sentencia: select; select": "select 1; select 2",
    "una sola sentencia: comentario no la esconde": "select 1 /* ; */ ; select 2",
    "una sola sentencia: ; tras comentario de línea": "select 1;-- fin\nselect 2",
    "dos ; seguidos": "select 1;;",
    "identificador entre comillas": 'select 1 from "public"."entes"',
    "función entre comillas": "select \"set_config\"('x', 'y', true)",
    "función de otro esquema": "select auth.jwt()",
    "función de pg_catalog": "select pg_catalog.count(*)",
    "función con tres partes": "select a.b.current_rol()",
    "función no listada": "select pg_sleep(1)",
    "función generate_series (recursos)": "select * from generate_series(1, 100000000)",
    "nextval": "select nextval('x')",
    "current_setting": "select current_setting('request.jwt.claims', true)",
    "mención de role en una cadena": "select 1 where $1 = 'role'",
    "mención de pm.interno en una cadena": "select 'pm.interno'",
    # script 39 (H10): la marca req.interno de cerrar_requerimiento tampoco se puede tocar desde la app
    "mención de req.interno en una cadena": "select 'req.interno'",
    "mención de req . interno con espacios": "select 1 where $1 = 'req . interno'",
    "req.interno por pg_settings": "update pg_settings set setting = '1' where name = 'req.interno'",
    "set_config de req.interno": "select set_config('req.interno', '1', true)",
    "referencia a una tabla del esquema pg_temp": "select * from pg_temp.t",
    "comentario sin cerrar": "select 1 /* sin cerrar",
    "cadena sin cerrar": "select 'sin cerrar",
    "cadena entre dólares sin cerrar": "select $a$ sin cerrar",
    "barra invertida en una cadena": "select 'a\\' ; drop table x; --'",
    "espacio no ASCII de PostgreSQL": "select pg_sleep(1)",
    "operator() de PostgreSQL": "select 1 operator(pg_catalog.+) 2",
    "copy": "copy public.entes to stdout",
    "call": "call public.cargar_historico($1)",
    "lock": "lock table public.entes",
    "truncate": "truncate public.entes",
    "explain": "explain select 1",
    "values suelto": "values (1)",
    "show": "show statement_timeout",
    "vacío": "",
    "solo ;": ";",
    "comillas simples y luego ; escondido en E": "select E'\\'; select 1; --'",
    # RONDA 3, N3: PostgreSQL une dos cadenas separadas por un salto de línea ('p' + salto + 'g_authid' = 'pg_authid')
    "N3 dos cadenas con salto de línea": "select ('p'\n'g_authid')::regclass::oid::int",
    "N3 dos cadenas con salto y comentario": "select 'set_con' /* x */\n'fig'",
    "N3 dos cadenas con comentario de línea": "select 'a' -- fin de línea\n'b'",
    "N3 dos cadenas con espacio (no une, pero no hay motivo para admitirlo)": "select 'a' 'b'",
    # RONDA 3, N2: la notación de atributo llama a una función de una fila sin paréntesis
    "N2 t.row_to_json": "select t.row_to_json from (select 1 as a) t",
    "N2 t.to_json": "select t.to_json from (select 1 as a) t",
    "N2 t.hash_record": "select t.hash_record from (select 1 as a) t",
    "N2 t.quote_literal": "select t.quote_literal from (select 1 as a) t",
    "N2 con esquema de tres partes": "select public.t.row_to_json from (select 1 as a) t",
    # RONDA 4, N2 (bloqueante del validador, .validacion/ronda3_validador_2.py B1 y _3.py): la notación de
    # atributo sobre una EXPRESIÓN, un parámetro o un alias llama a CUALQUIER función de un argumento (ts_stat(text)
    # ejecuta el SQL que recibe: un usuario «enlace» se pasaba por admin). Las 8 formas del validador:
    "N2r4 ($1::text).ts_stat (SQL arbitrario por parámetro)": "select ($1::text).ts_stat",
    "N2r4 $1.ts_stat": "select $1.ts_stat",
    "N2r4 (t).row_to_json": "select (t).row_to_json from (select 1 as a) t",
    "N2r4 (array[t])[1].to_json": "select (array[t])[1].to_json from (select 1 as a) t",
    "N2r4 ('x'::regclass).nextval": "select ('public.s'::regclass).nextval",
    "N2r4 (0::oid).lo_create": "select (0::oid).lo_create",
    "N2r4 ('request.' || 'jwt.claims').current_setting": "select ('request.' || 'jwt.claims').current_setting",
    "N2r4 ('ro' || 'le').current_setting": "select ('ro' || 'le').current_setting",
    # ...variantes con espacios, comentarios, mayúsculas y saltos de línea
    "N2r4 espacios alrededor del punto": "select ( $1::text ) . ts_stat",
    "N2r4 comentario entre ) y el punto": "select ($1::text)/**/./**/ts_stat",
    "N2r4 comentario de línea entre ) y el punto": "select ($1::text) -- x\n.ts_stat",
    "N2r4 mayúsculas": "SELECT ($1::TEXT).TS_STAT",
    "N2r4 salto de línea tras el paréntesis": "select ($1::text)\n.\nts_stat",
    "N2r4 subconsulta escalar (select ...).ts_stat": "select (select $1::text).ts_stat",
    "N2r4 corchete ].lo_create": "select (array[$1::text])[1].lo_create",
    "N2r4 cadena literal 'x'.ts_stat": "select 'select 1'.ts_stat",
    "N2r4 número 1 .ts_stat": "select 1 .ts_stat",
    "N2r4 resultado de función (lower($1)).ts_stat": "select (lower($1)).ts_stat",
    "N2r4 resultado de CASE (case ... end).ts_stat": "select (case when true then $1 end).ts_stat",
    # alias de una función escalar (el alias ES el valor): x.ts_stat llama a ts_stat(x)
    "N2r4 alias escalar x.ts_stat": "select x.ts_stat from unnest(array[$1::text]) x",
    "N2r4 alias de fila t.ts_stat": "select t.ts_stat from public.entes t",
    "N2r4 alias t.lo_create": "select t.lo_create from (select 1 as a) t",
    "N2r4 alias t.nextval": "select t.nextval from (select 1 as a) t",
    "N2r4 alias t.current_setting": "select t.current_setting from (select 1 as a) t",
    "N2r4 tabla calificada public.entes.ts_stat": "select public.entes.ts_stat from public.entes",
    "N2r4 columna y luego función e.id.ts_stat": "select e.id.ts_stat from public.entes e",
    "N2r4 nombre desconocido e.noexiste": "select e.noexiste from public.entes e",
    "N2r4 tabla de otro esquema auth.users": "select u.id from auth.users u",
    "N2r4 tabla conocida en otro esquema otro.entes": "select 1 from otro.entes",
    "N2r4 punto sin nombre t.": "select t. from public.entes t",
    "N2r4 punto al principio": ".x",
    # RONDA 5, O-1 (validador de la ronda 4, A29/A46/A47): una palabra de sintaxis con paréntesis que PostgreSQL admite
    # como nombre de función ya no se acepta en cualquier lugar (``select like('a','a')`` llamaba a pg_catalog.like)
    "O-1 select like('a','a') (A29)": "select like('a', 'a')",
    "O-1 select ilike": "select ilike('a', 'a')",
    "O-1 select is": "select is(1, 1)",
    "O-1 select join": "select join(1)",
    "O-1 select over": "select over(1)",
    "O-1 select filter (A46)": "select filter(1)",
    "O-1 select set (A47)": "select set(1)",
    "O-1 select by": "select by(1)",
    "O-1 select conflict": "select conflict(1)",
    "O-1 select materialized": "select materialized(1)",
    "O-1 select partition": "select partition(1)",
    "O-1 select overlaps como función": "select overlaps(now(), now(), now(), now())",
    "O-1 like en WHERE tras and": "select 1 where true and like('a', 'a')",
    "O-1 like tras not": "select not like('a', 'a')",
    "O-1 like como argumento": "select coalesce(like('a', 'a'), false)",
    "O-1 like en FROM": "select * from like('a', 'a')",
    "O-1 like en ORDER BY": "select 1 from public.entes order by like('a', 'a')",
    "O-1 join en FROM": "select * from join(1)",
    "O-1 set tras una coma de un update": "update public.entes set nombre = $1, set(1)",
    "O-1 set con otro argumento": "update public.entes set nombre = set($1)",
    "O-1 materialized tras not (select)": "select not materialized(1)",
    "O-1 like con esquema": "select pg_catalog.like('a', 'a')",
    "O-1 función con definición de columnas en FROM": "with a as (select 1) select * from f(x) as (a int)",
}


@pytest.mark.parametrize(("nombre", "sql"), list(ATAQUES_SQL.items()), ids=list(ATAQUES_SQL))
def test_el_candado_rechaza_cada_ataque_de_los_validadores_como_literal(nombre: str, sql: str) -> None:
    del nombre
    assert revisar_sql(sql), "pasó la lista blanca"
    codigo = f"async def f(con):\n    await con.execute({sql!r})\n"
    hallazgos = revisar_codigo(codigo, "modules/ejemplo/infraestructura/repositorio.py")
    assert any(h.regla.startswith("SQL no permitido") for h in hallazgos), [str(h) for h in hallazgos]


def test_la_misma_consulta_como_constante_de_modulo_tambien_se_revisa() -> None:
    consulta = "select query_to_xml('commit', true, false, '')"
    codigo = f"CONSULTA = {consulta!r}\nasync def f(con):\n    await con.fetch(CONSULTA)\n"
    hallazgos = revisar_codigo(codigo, "modules/ejemplo/infraestructura/repositorio.py")
    assert any("query_to_xml" in h.regla for h in hallazgos), [str(h) for h in hallazgos]


@pytest.mark.parametrize(
    "codigo",
    [
        # la constante se vuelve a asignar con otro valor: ya no es fiable
        'CONSULTA = "select 1"\nCONSULTA = construir()\nasync def f(con):\n    await con.fetch(CONSULTA)',
        # un parámetro del mismo nombre le hace sombra a la constante
        'CONSULTA = "select 1"\nasync def f(con, CONSULTA):\n    await con.fetch(CONSULTA)',
        # se declara global y se cambia dentro de una función
        'CONSULTA = "select 1"\ndef g(x):\n    global CONSULTA\n    CONSULTA = x\n'
        "async def f(con):\n    await con.fetch(CONSULTA)",
        # se importa de otro archivo
        "from otro import CONSULTA\nasync def f(con):\n    await con.fetch(CONSULTA)",
        # += sobre la constante
        'CONSULTA = "select 1"\nCONSULTA += x\nasync def f(con):\n    await con.fetch(CONSULTA)',
        # variable local con un literal (no es constante de módulo)
        'async def f(con):\n    q = "select 1"\n    await con.fetch(q)',
    ],
    ids=["reasignada", "parametro_del_mismo_nombre", "global", "importada", "aumentada", "variable_local"],
)
def test_una_constante_que_se_enlaza_mas_de_una_vez_no_es_literal(codigo: str) -> None:
    hallazgos = revisar_codigo(codigo, "modules/ejemplo/infraestructura/repositorio.py")
    assert any("que no es literal" in h.regla for h in hallazgos), [str(h) for h in hallazgos]


# ---------------------------------------------------------------------------------------------------------------------
# Ejemplos CORRECTOS: sin falsas alarmas (tanto por revisar_sql como dentro del candado de código)
# ---------------------------------------------------------------------------------------------------------------------
SQL_CORRECTO = [
    "select * from public.requerimientos where id = $1",
    "select count(*) from public.pm_planes p where p.dependencia_id = public.current_dep()",
    "insert into public.notificaciones (dependencia, asunto) values ($1, $2)"
    " on conflict (dependencia) do update set asunto = excluded.asunto returning id",
    "update public.config set dias_rojo = $1 where id = 1",
    "with r as (select id from public.requerimientos where estado = $1) select count(*) from r;",
    "select public.cerrar_requerimiento($1::uuid, $2, $3::date)",
    "select coalesce(max(x), 0), lower(nombre) from public.entes"
    " where nombre ilike '%' || $1 || '%' order by 2 limit 10",
    "select s.* from public.pm_papelera() s",
    "select x::numeric(10,2) from (values ($1)) as v(x)",
    "delete from public.tema_manual where id = any($1::uuid[]) returning id",
    "select r.id, row_number() over (partition by r.dependencia_id order by r.id) from public.requerimientos r",
    "select count(*) filter (where estado = 'abierto') from public.requerimientos -- cuenta los abiertos\n",
    "select 'dato -- no es comentario; ni /* esto */' as texto, $$otra; cadena$$ as otra",
    "select cast($1 as numeric(10,2)), extract(year from now()), substring($2 from 1 for 3)",
    "select * from public.verificar_cadena_auditoria()",
    "select id from public.accesos where user_id = auth.uid()",
    "select id from public.requerimientos where exists (select 1 from public.entes e where e.id = ente_id)",
    "select public.escalar_requerimiento($1::uuid, $2)",
    # Ronda 3: nada de esto debe dar falsa alarma con N2 y N3
    "select 'a' || 'b', 'c' from public.entes",
    "select interval '1 day', date '2026-01-01', x'1F'::int, b'101'::int",
    "select e.id as row_to_json, e.nombre as to_json from public.entes e",
    "select to_jsonb(e), jsonb_build_object('id', e.id) from public.entes e",
    "select coalesce('a', 'b'), nullif('x', 'y')",
    # Ronda 4: alias.columna con columnas conocidas del esquema (regla 7), tablas con esquema y salida de funciones
    "select e.id, e.nombre from public.entes e where e.id = $1",
    "select r.*, e.nombre from public.requerimientos r join public.entes e on e.id = r.ente_id",
    "select public.entes.nombre from public.entes",
    "select s.ok, s.total from public.verificar_cadena_auditoria() s",
    "select (e).* from public.entes e",
    "select (public.verificar_cadena_auditoria()).*",
    "select E.ID from public.entes E",  # mayúsculas
    "select e . nombre from public.entes e",  # espacios alrededor del punto
    "select e./**/nombre from public.entes e",  # comentario tras el punto
    "select count(*) filter (where r.estado = 'abierto') from public.requerimientos r",
    "select 1.5, .5, 2.",  # un número con punto no es notación de atributo
    # Ronda 5 (O-1 y O-5): sintaxis legítima de las palabras que también son funciones y columnas de una CTE
    "select e.id from public.entes e where e.nombre not like ($1 || '%') and e.sigla ilike ($2)",
    "select e.id from public.entes e left join (select 1 as a) y on true",
    "with c as materialized (select 1 as a) select a from c",
    "update public.entes e set (nombre, sigla) = ($1, $2) where e.id = $3",
    "with c(ente, n) as (select id, count(*) from public.requerimientos group by 1) select ente, n from c",
    "select (now(), now()) overlaps (now(), now()), collation for ('a')",
]


@pytest.mark.parametrize("sql", SQL_CORRECTO)
def test_el_sql_correcto_pasa_la_lista_blanca(sql: str) -> None:
    assert revisar_sql(sql) == []
    codigo = f"async def f(con, v):\n    await con.fetch({sql!r}, v)\n"
    assert revisar_codigo(codigo, "modules/ejemplo/infraestructura/repositorio.py") == []


def test_las_funciones_permitidas_no_incluyen_nada_peligroso() -> None:
    nombres = FUNCIONES_PERMITIDAS | FUNCIONES_PUBLIC
    assert not {
        n for n in nombres if n.startswith(("pg_", "lo_", "set_", "query_to", "ts_", "dblink", "current_setting"))
    }
    assert FUNCIONES_PERMITIDAS.isdisjoint(FUNCIONES_PUBLIC)


def test_cada_funcion_de_public_de_la_lista_existe_en_los_scripts_de_supabase() -> None:
    texto = "\n".join(p.read_text(encoding="utf-8") for p in sorted((RAIZ_REPOSITORIO / "supabase").glob("[0-3]*.sql")))
    definidas = {
        m.group(1).lower()
        for m in re.finditer(r"create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?(\w+)\s*\(", texto, re.I)
    }
    assert definidas >= FUNCIONES_PUBLIC, sorted(FUNCIONES_PUBLIC - definidas)


PERMITIDOS = [
    'await con.fetch("select * from public.requerimientos where id = $1", rid)',
    'CONSULTA = "select 1"\nasync def f(con):\n    await con.fetch(CONSULTA)',
    'async def f(con):\n    """Menciona set_config( y request.jwt y set role."""\n    await con.execute("select 1")',
    'MENSAJE = f"Falta el valor {1}"',  # f-string que no es SQL
    'async def f(con):\n    # set_config( en un comentario no cuenta\n    await con.execute("select 1")',
    'MENSAJE = "Fecha de fin (end) del plan; se revisa al comenzar (begin no es SQL aquí)"',
    'async def f(con):\n    await con.fetch(query="select 1")',
    'CONSULTA: Final = "select 1"\nasync def f(con):\n    await con.fetchval(CONSULTA)',
]


@pytest.mark.parametrize("codigo", PERMITIDOS)
def test_el_candado_no_da_falsas_alarmas_con_codigo_correcto(codigo: str) -> None:
    assert revisar_codigo(codigo, "modules/ejemplo/infraestructura/repositorio.py") == []


def test_savepoint_ya_no_se_permite_en_el_codigo_de_la_aplicacion() -> None:
    """La lista blanca solo admite select/insert/update/delete/with; un módulo que necesite savepoint lo pide por
    revisión."""
    codigo = 'async def f(con):\n    await con.execute("savepoint s")\n'
    assert any("savepoint" in h.regla for h in revisar_codigo(codigo, "modules/x/infraestructura/r.py"))


def test_dentro_de_la_puerta_unica_se_permiten_las_palabras_pero_no_el_sql_armado() -> None:
    bien = "async def f(con, v):\n    await con.fetchval(\"select set_config('request.jwt.claims', $1, true)\", v)\n"
    assert revisar_codigo(bien, PUERTA_UNICA) == []
    mal = 'async def f(con, v):\n    await con.execute(f"set local role {v}")\n'
    assert "SQL armado con f-string: use parámetros" in [h.regla for h in revisar_codigo(mal, PUERTA_UNICA)]


def test_en_el_nucleo_sigue_valiendo_una_sola_sentencia() -> None:
    dos = 'async def f(con):\n    await con.execute("select 1; commit")\n'
    for archivo in PUEDEN_USAR_LA_MARCA:
        assert any("más de una sentencia" in h.regla for h in revisar_codigo(dos, archivo))


def test_el_reinicio_completo_solo_se_admite_tal_cual_en_bd_py() -> None:
    discard = 'async def f(con):\n    await con.execute("discard all")\n'
    assert revisar_codigo(discard, "core/bd.py") == []
    assert revisar_codigo(discard, "core/otro.py")  # en cualquier otro archivo se rechaza
    mal = 'async def f(con):\n    await con.execute("discard all; commit")\n'
    assert revisar_codigo(mal, "core/bd.py")


def test_la_marca_solo_se_acepta_en_los_dos_archivos_del_nucleo() -> None:
    codigo = "async def f(con, q):\n    await con.fetch(q)  # sql-literal-ok\n"
    assert revisar_codigo(codigo, "core/bd.py") == []
    assert revisar_codigo(codigo, "core/contexto_bd.py") == []
    assert [h.regla for h in revisar_codigo(codigo, "core/otra_cosa.py")] == [
        "la marca «sql-literal-ok» solo vale en bd.py y contexto_bd.py"
    ]


def test_un_archivo_prohibido_sembrado_en_una_copia_del_arbol_hace_fallar_la_revision(tmp_path: Path) -> None:
    copia = tmp_path / "control_entes"
    shutil.copytree(CODIGO, copia, ignore=shutil.ignore_patterns("__pycache__"))
    assert revisar_arbol(copia) == []  # la copia limpia pasa
    destino = copia / "modules" / "ejemplo" / "infraestructura"
    destino.mkdir(parents=True)
    (destino / "__init__.py").write_text("", encoding="utf-8")
    (destino / "repositorio.py").write_text(
        "async def buscar(con, rol, tabla):\n"
        '    await con.execute("set role " + rol)\n'
        "    await con.fetch(\"select query_to_xml('commit', true, false, '')\")\n"
        '    return await con.fetch(f"select * from {tabla}")\n',
        encoding="utf-8",
    )
    reglas = {h.regla for h in revisar_arbol(copia)}
    assert "«set role» fuera de core/contexto_bd.py" in reglas
    assert "SQL armado con f-string: use parámetros" in reglas
    assert "SQL armado con + o %: use parámetros" in reglas
    assert any(r.startswith("SQL no permitido: función no permitida: query_to_xml(") for r in reglas)


# ---------------------------------------------------------------------------------------------------------------------
# RONDA 3 (4-dic-2026): las 9 formas A1 a A9 de ``.validacion/ronda2_validador_1.py`` que PASABAN el candado, más las
# variantes cercanas. Cada una debe producir al menos un hallazgo; sin la regla (mutación) la prueba falla.
# ---------------------------------------------------------------------------------------------------------------------
ARCHIVO_DE_UN_MODULO = "modules/ejemplo/infraestructura/repositorio.py"
FORMAS_A = {
    "A1 parchear el método _cebd_permitir de la clase": (
        "from control_entes.core.contexto_bd import ConexionUsuario\n"
        "ConexionUsuario._cebd_permitir = lambda self, consulta: None\n"
    ),
    "A2 reemplazar _cebd_problemas_del_sql del módulo": (
        "from control_entes.core import contexto_bd\ncontexto_bd._cebd_problemas_del_sql = lambda consulta: ()\n"
    ),
    "A3 setattr con texto literal": "def f(bd):\n    setattr(bd, '_cebd_revisar_sql', False)\n",
    "A4 getattr(bd, '_cebd_conexion') y método con alias": (
        "async def f(bd, texto):\n"
        "    crudo = getattr(bd, '_cebd_conexion')\n"
        "    metodo = crudo.fetch\n"
        "    return await metodo(texto)\n"
    ),
    "A5 ConexionUsuario(con, None, False) posicional": (
        "from control_entes.core.contexto_bd import ConexionUsuario\n"
        "def f(con):\n    return ConexionUsuario(con, None, False)\n"
    ),
    "A6 vars(modulo)[...] = False": (
        "from control_entes.core import contexto_bd\nvars(contexto_bd)['_REVISAR_SQL_POR_DEFECTO'] = False\n"
    ),
    "A7 conexión cruda del pool + texto partido + método con alias (suplantación)": (
        "SQL = 'select set_' + \"config('request.\" + \"jwt.claim.sub', $1, true)\"\n"
        "async def f(pool, uid):\n"
        "    async with pool.acquire() as con:\n"
        "        metodo = con.fetchval\n"
        "        return await metodo(SQL, uid)\n"
    ),
    "A8 functools.partial sobre bd.fetch": (
        "import functools\nasync def f(bd, texto):\n    return await functools.partial(bd.fetch)(texto)\n"
    ),
    "A9 subclase que redefine _cebd_permitir": (
        "from control_entes.core.contexto_bd import ConexionUsuario\n"
        "class Mia(ConexionUsuario):\n    def _cebd_permitir(self, consulta):\n        return None\n"
    ),
}


@pytest.mark.parametrize("codigo", list(FORMAS_A.values()), ids=list(FORMAS_A))
def test_el_candado_detecta_las_formas_a1_a9_del_validador(codigo: str) -> None:
    hallazgos = revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO)
    assert hallazgos, "PASA EL CANDADO (0 hallazgos)"


# Variantes y formas vecinas (cada una con la parte de la regla que debe nombrarla)
OTRAS_FORMAS = [
    ("ConexionUsuario._cebd_permitir = lambda s, c: None", "«_cebd_permitir»"),
    ("bd._cebd_problemas_del_sql = None", "«_cebd_problemas_del_sql»"),
    ("getattr(bd, '_cebd_conexion')", "getattr() sobre «_cebd_conexion»"),
    ("getattr(bd, '_cebd_viva')()", "getattr() sobre «_cebd_viva»"),
    ("setattr(bd, '_cebd_activa', False)", "setattr() sobre «_cebd_activa»"),
    ("setattr(bd, nombre_que_llega, 1)", "setattr() con un nombre que no es literal"),
    ("setattr(bd, 'fetch', otra)", "setattr() sobre «fetch»"),
    ("setattr(bd, '_cualquier_cosa', 1)", "setattr() sobre «_cualquier_cosa»"),
    ("delattr(bd, '_cebd_revisar_sql')", "delattr() sobre «_cebd_revisar_sql»"),
    ("delattr(bd, nombre_que_llega)", "delattr() con un nombre que no es literal"),
    ("operator.attrgetter('_cebd_conexion')(bd)", "attrgetter() sobre «_cebd_conexion»"),
    ("operator.attrgetter(nombre_que_llega)(bd)", "attrgetter() con un nombre que no es literal"),
    ("operator.methodcaller('fetch', 'select 1')(bd)", "methodcaller() sobre «fetch»"),
    ("bd.__dict__['_cebd_revisar_sql'] = False", "acceso a «__dict__»"),
    ("vars(bd)", "vars() no se usa"),
    ("object.__setattr__(bd, 'x', 1)", "acceso a «__setattr__»"),
    ("bd.__getattribute__('fetch')", "acceso a «__getattribute__»"),
    ("nombre = b'_conexion'.decode()", "bytes literal con .decode()"),
    ("ConexionUsuario(con, None, False)", "ConexionUsuario(...) solo la crea"),
    ("contexto_bd.ConexionUsuario(con)", "ConexionUsuario(...) solo la crea"),
    ("type(bd)(con, None, False)", "type(x)(...) crea objetos"),
    ("bd.__class__(con, None, False)", "__class__(...) crea objetos"),
    ("class Mia(contexto_bd.ConexionUsuario):\n        pass", "subclase de ConexionUsuario"),
    ("from control_entes.core.contexto_bd import ConexionUsuario as C", "importada con otro nombre"),
    ("from control_entes.core.contexto_bd import _cebd_problemas_del_sql", "importa «_cebd_problemas_del_sql»"),
    ("from control_entes.core.contexto_bd import _otra_cosa", "importa «_otra_cosa»"),
    ("def _cebd_permitir(self, consulta):\n        return None", "define «_cebd_permitir»"),
    ("x = _REVISAR_SQL_POR_DEFECTO", "uso del nombre «_REVISAR_SQL_POR_DEFECTO»"),
    ("x = '_cebd_conexion'", "texto «_cebd_conexion»"),
    ("async with pool.acquire() as con:\n        pass", "pool.acquire fuera de core/"),
    ("con = await pool.acquire()", "pool.acquire fuera de core/"),
    ("tomar = pool.acquire", "pool.acquire fuera de core/"),
    ("con = await asyncpg.connect(dsn)", "asyncpg.connect fuera de core/"),
    ("pool = await asyncpg.create_pool(dsn)", "asyncpg.create_pool fuera de core/"),
    ("from asyncpg import connect", "asyncpg.connect fuera de core/"),
    ("from asyncpg import create_pool", "asyncpg.create_pool fuera de core/"),
    ("m = bd.fetch", "«fetch» nombrado sin llamarlo"),
    ("m = bd.execute", "«execute» nombrado sin llamarlo"),
    ("f = functools.partial(bd.fetchrow, 'select 1')", "«fetchrow» nombrado sin llamarlo"),
    ("lista = list(map(bd.fetchval, consultas))", "«fetchval» nombrado sin llamarlo"),
    ("bd.fetch = otra", "«fetch» nombrado sin llamarlo"),
    ("importlib.import_module('control_entes.core.contexto_bd')", "import_module() no se usa"),
    ("configurar_verificacion_por_sentencia(False)", "solo la llama main.py"),
    ("contexto_bd.configurar_verificacion_por_sentencia(False)", "solo la llama main.py"),
    (
        "async with contexto_de_usuario(pool, sesion, verificar_cada_sentencia=False) as bd:\n        pass",
        "solo se usa en las pruebas",
    ),
    (
        "X = 'select set_' + 'config(' + \"'a', 'b', true)\"",
        "«set_config(» fuera de core/contexto_bd.py (texto partido",
    ),
    ("X = 'set ' + 'role ' + 'none'", "«set role» fuera de core/contexto_bd.py (texto partido"),
]


@pytest.mark.parametrize(("linea", "regla"), OTRAS_FORMAS, ids=[f"{r} | {li[:35]}" for li, r in OTRAS_FORMAS])
def test_el_candado_detecta_las_variantes_de_las_formas_a(linea: str, regla: str) -> None:
    codigo = f"async def f(con, bd, pool, sesion, dsn, nombre_que_llega, consultas, otra):\n    {linea}\n"
    hallazgos = revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO)
    assert any(regla in h.regla for h in hallazgos), [str(h) for h in hallazgos]


CODIGO_CORRECTO_DE_ACCESO = [
    # anotar el tipo con la clase de la puerta es normal; crearla o heredarla, no
    "from control_entes.core.contexto_bd import ConexionUsuario, contexto_de_usuario\n"
    "async def f(bd: ConexionUsuario) -> None:\n    await bd.fetch('select 1')",
    "async def f(request):\n    return getattr(request.state, 'id_peticion', '')",
    "async def f(bd):\n    return await asyncio.gather(bd.fetch('select 1'), bd.fetchval('select 2'))",
    "async def f(candado):\n    async with candado:\n        pass",
    "import asyncpg\nasync def f(fila: asyncpg.Record) -> int:\n    return fila['id']",
    "async def f(v):\n    async with contexto_de_usuario(pool, sesion) as bd:\n"
    "        return await bd.execute('select 1', v)",
    "TEXTO = 'a' + 'b'",  # sumar textos inocentes no es una alarma
    "TEXTO = 'Fecha de ' + 'fin'",
    "class Mia(Exception):\n    pass",
    "def f(x):\n    return getattr(x, 'nombre', None)",
]


@pytest.mark.parametrize("codigo", CODIGO_CORRECTO_DE_ACCESO)
def test_el_candado_de_acceso_no_da_falsas_alarmas(codigo: str) -> None:
    assert revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO) == []


# ---------------------------------------------------------------------------------------------------------------------
# RONDA 4 (4-dic-2026): las evasiones E01 a E17 de ``.validacion/ronda3_validador_1.py`` (formas nuevas del candado) y
# las falsas alarmas F01 a F05 con código normal de módulos futuros. Cada forma de EVASIONES debe dar al menos un
# hallazgo (sin la regla que la detecta, la prueba falla: mutaciones en la bitácora de DISENO_BACKEND §13.3).
# ---------------------------------------------------------------------------------------------------------------------
CABECERA = "async def f(con, bd, pool, sesion, dsn, nombre, consultas, otra, candado, caso, m):\n"
EVASIONES = {
    "E01 SQL por parámetro con ($1::text).ts_stat (lo rechaza la lista blanca, regla 7)": (
        CABECERA + "    return await bd.fetch('select ($1::text).ts_stat', nombre)\n"
    ),
    "E02 notación de atributo tras paréntesis (t).row_to_json": (
        CABECERA + "    return await bd.fetch('select (t).row_to_json from (select 1 as a) t')\n"
    ),
    "E03 attrgetter importado con alias y nombre partido": (
        "from operator import attrgetter as ag\n" + CABECERA + "    return ag('_con' + 'exion')(bd)\n"
    ),
    "E04 getattr guardado en una variable y nombre partido": (
        CABECERA + "    g = getattr\n    return g(bd, '_con' + 'exion')\n"
    ),
    "E05 setattr guardado en una variable (apagaba la revisión)": (
        CABECERA + "    s = setattr\n    s(bd, '_revisar' + '_sql', False)\n"
    ),
    "E06 inspect.getattr_static con nombre partido": (
        "import inspect\n" + CABECERA + "    return inspect.getattr_static(bd, '_con' + 'exion').__get__(bd)\n"
    ),
    "E07 nombre con bytes.decode": CABECERA + "    g = getattr\n    return g(bd, b'_conexion'.decode())\n",
    "E08 recorrer __slots__ con attrgetter con alias": (
        "from operator import attrgetter as ag\n" + CABECERA + "    return [ag(n)(bd) for n in type(bd).__slots__]\n"
    ),
    "E09 cambiar el valor por defecto de revisar_sql (__wrapped__.__kwdefaults__)": (
        "from control_entes.core.contexto_bd import contexto_de_usuario\n"
        "contexto_de_usuario.__wrapped__.__kwdefaults__['revisar_sql'] = False\n"
    ),
    "E10 match con patrón de clase que extrae la conexión": (
        "from control_entes.core.contexto_bd import ConexionUsuario\n"
        + CABECERA
        + "    match bd:\n        case ConexionUsuario(_cebd_conexion=crudo):\n            return crudo\n"
    ),
    "E10b match con patrón de clase sobre cualquier objeto con un interno": (
        CABECERA + "    match bd:\n        case Otra(_cebd_conexion=crudo):\n            return crudo\n"
    ),
    "E11 sys.modules y setattr con alias": (
        "import sys\n"
        + CABECERA
        + "    s = setattr\n    s(sys.modules['control_entes.core.contexto_bd'], '_REVISAR' + '_SQL', False)\n"
    ),
    "E11b from sys import modules": "from sys import modules\nX = modules\n",
    "E12 asyncpg.connection.connect (módulo interno de asyncpg)": (
        "import asyncpg.connection\n" + CABECERA + "    return await asyncpg.connection.connect(dsn)\n"
    ),
    "E12b from asyncpg.connection import connect": "from asyncpg.connection import connect\n",
    "E13 asyncpg.pool.create_pool": "import asyncpg.pool\n"
    + CABECERA
    + "    return await asyncpg.pool.create_pool(dsn)\n",
    "E13b import asyncpg as ap y ap.pool.create_pool": (
        "import asyncpg as ap\n" + CABECERA + "    return await ap.pool.create_pool(dsn)\n"
    ),
    "E13c asyncpg guardado en una variable": "import asyncpg\n"
    + CABECERA
    + "    m = asyncpg\n    return await m.connect(dsn)\n",
    "E14 conexión del pool por sus internos (_holders[0]._con)": CABECERA + "    return pool._holders[0]._con\n",
    "E15 consulta directa sobre el pool (pool.fetch)": (
        CABECERA + "    return await pool.fetch('select id from public.requerimientos')\n"
    ),
    "E15b pool.execute": CABECERA + "    return await pool.execute('select 1')\n",
    "E15c self.pool.fetchval": (
        "class R:\n    async def f(self):\n        return await self.pool.fetchval('select 1')\n"
    ),
    "E15d pool.release": CABECERA + "    await pool.release(con)\n",
    "E16 crear_pool propio en un módulo": (
        "from control_entes.core.bd import crear_pool\n"
        + CABECERA
        + "    p = await crear_pool(dsn)\n    return await p.fetchval('select 1')\n"
    ),
    "E16b alias de un pool (otro = pool; otro.fetch)": CABECERA
    + "    otro = pool\n    return await otro.fetch('select 1')\n",
    "E17 gc.get_objects busca la conexión cruda": (
        "import gc\n"
        + CABECERA
        + "    return [o for o in gc.get_objects() if type(o).__name__ == 'PoolConnectionProxy']\n"
    ),
    "E17b sys._getframe().f_back.f_locals (variables de contexto_de_usuario)": (
        "import sys\n" + CABECERA + "    return sys._getframe().f_back.f_locals\n"
    ),
    "E17c __reduce_ex__ devuelve el estado con la conexión": CABECERA + "    return bd.__reduce_ex__(2)\n",
    "E17d asignar un atributo a ConexionUsuario": (
        "from control_entes.core.contexto_bd import ConexionUsuario\nConexionUsuario.fetch = lambda self, q: None\n"
    ),
}


@pytest.mark.parametrize("codigo", list(EVASIONES.values()), ids=list(EVASIONES))
def test_el_candado_detecta_las_evasiones_del_validador_de_la_ronda_4(codigo: str) -> None:
    hallazgos = revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO)
    assert hallazgos, "PASA EL CANDADO (0 hallazgos)"


# Formas «solo con mala intención» que un análisis del árbol sintáctico NO puede detener: se documentan como LÍMITE
# CONOCIDO (el candado es contra descuidos, no contra malicia: quien ejecuta Python dentro del backend con la
# credencial de ce_app puede suplantar a cualquiera; contra eso valen la revisión de cada PR, uv.lock y la RLS).
# ``xfail`` estricto: si algún día el candado empieza a detectarlas, la prueba avisa para quitar la marca y actualizar
# el documento.
LIMITES_CONOCIDOS = {
    "ctypes lee la memoria del objeto": (
        "import ctypes\n" + CABECERA + "    return ctypes.cast(id(bd), ctypes.py_object).value\n"
    ),
    "otro controlador de PostgreSQL (psycopg) con su propia conexión": (
        "import psycopg\n" + CABECERA + "    return psycopg.connect(dsn)\n"
    ),
    "un proceso nuevo de Python (subprocess) con la configuración del entorno": (
        "import subprocess\nimport sys\n"
        + CABECERA
        + "    return subprocess.run([sys.executable, '-c', 'import os; print(os.environ)'], check=False)\n"
    ),
}


@pytest.mark.parametrize(
    "codigo",
    [
        pytest.param(c, marks=pytest.mark.xfail(strict=True, reason="límite conocido: el candado es contra descuidos"))
        for c in LIMITES_CONOCIDOS.values()
    ],
    ids=list(LIMITES_CONOCIDOS),
)
def test_limites_conocidos_del_candado_de_codigo(codigo: str) -> None:
    assert revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO), "no se detecta (límite conocido)"


SIN_FALSA_ALARMA = {
    "F01 asyncio.Lock().acquire() en un módulo": (
        "import asyncio\n" + CABECERA + "    l = asyncio.Lock()\n    await l.acquire()\n    l.release()\n"
    ),
    "F01b await asyncio.Lock().acquire() directo": (
        "import asyncio\nasync def f():\n    await asyncio.Lock().acquire()\n"
    ),
    "F02 await semaforo.acquire() (un asyncio.Semaphore)": CABECERA
    + "    await candado.acquire()\n    candado.release()\n",
    "F02b asyncio.Semaphore con async with": (
        "import asyncio\nSEM = asyncio.Semaphore(3)\nasync def f():\n    async with SEM:\n        pass\n"
    ),
    "F03 función auxiliar propia llamada _verificar": "def _verificar(token):\n    return bool(token)\n",
    "F04 función auxiliar propia llamada _cerrar": "def _cerrar(archivo):\n    archivo.close()\n",
    "F05 atributo propio self._activa en otra clase": (
        "class Filtro:\n    def __init__(self):\n        self._activa = True\n"
    ),
    "F05b atributos propios _conexion, _viva, _permitir y _revisar_sql en otra clase": (
        "class Otra:\n    def __init__(self):\n        self._conexion = None\n        self._revisar_sql = True\n"
        "    def _viva(self):\n        return self._conexion\n    def _permitir(self, x):\n        return x\n"
    ),
    "F10 diccionario con la clave '_activa'": "ESTADO = {'_activa': True, '_verificar': False}\n",
    "F11 anotar con asyncpg.Record y atrapar un error de PostgreSQL": (
        "import asyncpg\n"
        "async def f(fila: asyncpg.Record, bd) -> int:\n"
        "    try:\n        return await bd.fetchval('select 1')\n"
        "    except asyncpg.UniqueViolationError:\n        return fila['id']\n"
    ),
    "F11b asyncpg.exceptions.PostgresError y asyncpg.pool.PoolConnectionProxy como tipos": (
        "import asyncpg\nimport asyncpg.pool\n"
        "def f(x: asyncpg.pool.PoolConnectionProxy[asyncpg.Record]) -> None:\n"
        "    try:\n        pass\n    except asyncpg.exceptions.PostgresError:\n        pass\n"
    ),
    "F12 pasar el pool a contexto_de_usuario y cerrarlo": (
        "async def f(pool, sesion):\n"
        "    async with contexto_de_usuario(pool, sesion) as bd:\n        return await bd.fetch('select 1')\n"
    ),
    "F13 una variable llamada conexion o consulta (no es un interno)": (
        "async def f(conexion, consulta):\n    return conexion, consulta\n"
    ),
}


@pytest.mark.parametrize("codigo", list(SIN_FALSA_ALARMA.values()), ids=list(SIN_FALSA_ALARMA))
def test_el_candado_no_da_falsa_alarma_con_codigo_normal_de_la_ronda_4(codigo: str) -> None:
    assert revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO) == []


def test_el_prefijo_de_los_internos_es_unico_en_el_codigo_de_la_aplicacion() -> None:
    """Solo ``core/contexto_bd.py`` usa nombres con el prefijo de los internos (si otro archivo ya los usara, la
    prueba de arriba lo habría rechazado; esto lo dice con claridad)."""
    con_prefijo = {
        a.relative_to(CODIGO).as_posix()
        for a in CODIGO.rglob("*.py")
        if PREFIJO_DE_INTERNOS in a.read_text(encoding="utf-8")
    }
    assert con_prefijo == {PUERTA_UNICA}


def test_los_internos_de_conexion_usuario_llevan_el_prefijo() -> None:
    """Los nombres de ``ConexionUsuario`` que el candado vigila existen de verdad en la clase (si se renombran sin
    actualizar el candado, la prueba falla)."""
    from control_entes.core.contexto_bd import ConexionUsuario

    assert all(n.startswith(PREFIJO_DE_INTERNOS) for n in ConexionUsuario.__slots__)
    metodos = {n for n in vars(ConexionUsuario) if n.startswith("_") and not n.startswith("__")}
    assert metodos, "la prueba estaría vacía"
    assert all(es_interno(n) for n in metodos), sorted(n for n in metodos if not es_interno(n))


def test_en_core_si_se_permite_abrir_el_pool_y_tomar_una_conexion() -> None:
    codigo = "async def f(dsn, pool):\n    p = await asyncpg.create_pool(dsn)\n    c = await pool.acquire()\n"
    assert revisar_codigo(codigo, "core/bd.py") == []
    assert revisar_codigo(codigo, "core/otro.py") == []
    assert revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO)


def test_main_py_si_puede_configurar_la_verificacion_por_sentencia() -> None:
    codigo = "def f(config):\n    configurar_verificacion_por_sentencia(config.x)\n"
    assert revisar_codigo(codigo, "main.py") == []
    assert revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO)


def test_la_puerta_unica_conserva_sus_internos() -> None:
    """La puerta única SÍ puede nombrar sus internos y crear su clase (si no, no podría funcionar)."""
    texto = (CODIGO / PUERTA_UNICA).read_text(encoding="utf-8")
    assert "class ConexionUsuario" in texto
    assert revisar_codigo(texto, PUERTA_UNICA) == []


# ---------------------------------------------------------------------------------------------------------------------
# RONDA 5 (4-dic-2026), observación O-4 del validador de la ronda 4 (.validacion/ronda4_validador_2.py):
# (a) importar core.bd o crear_pool fuera de core/ y main.py (C04); (b) todo nombre anotado con asyncpg.Pool es un pool
# (C06); (c) tres falsas alarmas: multiprocessing.Pool con .terminate() (P01),
# isinstance(v, asyncpg.pgproto.pgproto.UUID) (P02) y una variable «spool» (P14, «pool» por subcadena).
# ---------------------------------------------------------------------------------------------------------------------
IMPORTAN_CORE_BD = {
    "C04 crear_pool importado con alias": (
        "from control_entes.core.bd import crear_pool as hacer\n"
        "async def f(dsn):\n    x = await hacer(dsn)\n    return x\n"
    ),
    "C04b import del módulo core.bd": "from control_entes.core import bd\nX = bd\n",
    "C04c import control_entes.core.bd": "import control_entes.core.bd\nX = 1\n",
    "C04d import control_entes.core.bd as b": "import control_entes.core.bd as b\nX = b\n",
    "C04e importación relativa desde un módulo de negocio": (
        "from ....core.bd import crear_pool\nasync def f(dsn):\n    return await crear_pool(dsn)\n"
    ),
    "C04f importación relativa del módulo": "from ....core import bd\nX = bd\n",
    "C04g crear_pool traído de otro sitio": "from control_entes.core import crear_pool\nX = crear_pool\n",
    "C04h control_entes.core.bd.crear_pool por atributos": (
        "import control_entes\nasync def f(dsn):\n    return await control_entes.core.bd.crear_pool(dsn)\n"
    ),
    "C04i from control_entes.core.bd import *": "from control_entes.core.bd import *\n",
}


@pytest.mark.parametrize("codigo", list(IMPORTAN_CORE_BD.values()), ids=list(IMPORTAN_CORE_BD))
def test_importar_core_bd_o_crear_pool_fuera_de_core_y_main_se_rechaza(codigo: str) -> None:
    hallazgos = revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO)
    assert any("core.bd" in h.regla or "crear_pool" in h.regla for h in hallazgos), [str(h) for h in hallazgos]


@pytest.mark.parametrize("archivo", ["core/otro.py", "core/sub/otro.py", "main.py"])
def test_el_nucleo_y_main_si_pueden_importar_core_bd(archivo: str) -> None:
    for codigo in (
        "from control_entes.core.bd import crear_pool\nasync def f(dsn):\n    return await crear_pool(dsn)\n",
        "from control_entes.core import bd\nX = bd\n",
        "from .bd import crear_pool\nX = crear_pool\n" if archivo.startswith("core/otro") else "X = 1\n",
    ):
        assert [h for h in revisar_codigo(codigo, archivo) if "core.bd" in h.regla] == [], codigo


def test_una_importacion_relativa_hacia_core_bd_se_resuelve_segun_el_archivo() -> None:
    # desde modules/ejemplo/infraestructura/r.py, cuatro puntos son control_entes
    assert any("core.bd" in h.regla for h in revisar_codigo("from ....core.bd import algo\n", ARCHIVO_DE_UN_MODULO))
    # con tres puntos apunta a otro lugar (control_entes.modules.core.bd): no es core.bd
    assert not any("core.bd" in h.regla for h in revisar_codigo("from ...core.bd import algo\n", ARCHIVO_DE_UN_MODULO))
    assert not any("core.bd" in h.regla for h in revisar_codigo("from .bd import algo\n", ARCHIVO_DE_UN_MODULO))
    # desde modules/r.py, dos puntos son control_entes
    assert any("core.bd" in h.regla for h in revisar_codigo("from ..core.bd import x\n", "modules/r.py"))


ANOTADOS_COMO_POOL = {
    "C06 parámetro anotado como asyncpg.Pool con otro nombre": (
        "import asyncpg\nasync def f(r: asyncpg.Pool):\n    return await r.execute('select 1')\n"
    ),
    "C06b asyncpg.Pool[asyncpg.Record]": (
        "import asyncpg\nasync def f(r: asyncpg.Pool[asyncpg.Record]):\n    return await r.fetch('select 1')\n"
    ),
    "C06c from asyncpg import Pool": (
        "from asyncpg import Pool\nasync def f(r: Pool):\n    return await r.fetchval('select 1')\n"
    ),
    "C06d asyncpg.pool.Pool": (
        "import asyncpg.pool\nasync def f(r: asyncpg.pool.Pool):\n    return await r.fetchval('select 1')\n"
    ),
    "C06e anotado con comillas": (
        "import asyncpg\nasync def f(r: 'asyncpg.Pool'):\n    return await r.fetchval('select 1')\n"
    ),
    "C06f Optional y unión con None": (
        "import asyncpg\nasync def f(r: asyncpg.Pool | None):\n    return await r.fetchval('select 1')\n"
    ),
    "C06g import asyncpg as ap": (
        "import asyncpg as ap\nasync def f(r: ap.Pool):\n    return await r.fetchval('select 1')\n"
    ),
    "C06h variable local anotada": (
        "import asyncpg\nasync def f(x):\n    r: asyncpg.Pool = x\n    return await r.fetch('select 1')\n"
    ),
    "C06i atributo anotado de una clase": (
        "import asyncpg\nclass R:\n    recursos: asyncpg.Pool\n"
        "    async def f(self):\n        return await self.recursos.fetch('select 1')\n"
    ),
    "C06j alias de un parámetro anotado": (
        "import asyncpg\nasync def f(r: asyncpg.Pool):\n    otro = r\n    return await otro.fetch('select 1')\n"
    ),
    "C06k typing.cast": (
        "import asyncpg\nfrom typing import cast\nasync def f(x):\n    r = cast(asyncpg.Pool, x)\n"
        "    return await r.fetch('select 1')\n"
    ),
    "C06l release sobre un pool anotado": (
        "import asyncpg\nasync def f(r: asyncpg.Pool, c):\n    await r.release(c)\n"
    ),
}


@pytest.mark.parametrize("codigo", list(ANOTADOS_COMO_POOL.values()), ids=list(ANOTADOS_COMO_POOL))
def test_todo_nombre_anotado_como_asyncpg_pool_es_un_pool(codigo: str) -> None:
    hallazgos = revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO)
    assert any("sobre el pool" in h.regla for h in hallazgos), [str(h) for h in hallazgos]


SIN_FALSA_ALARMA_R5 = {
    "P01 multiprocessing.Pool llamado pool, con terminate": (
        "from multiprocessing import Pool\ndef f(xs):\n    pool = Pool(2)\n    r = pool.map(str, xs)\n"
        "    pool.terminate()\n    return r\n"
    ),
    "P01b multiprocessing.Pool como gestor de contexto": (
        "import multiprocessing\ndef f(xs):\n    with multiprocessing.Pool(2) as pool:\n        pool.terminate()\n"
    ),
    "P01c import multiprocessing as mp": (
        "import multiprocessing as mp\ndef f(xs):\n    pool = mp.Pool(2)\n    pool.close()\n    pool.terminate()\n"
    ),
    "P01d ThreadPoolExecutor": (
        "from concurrent.futures import ThreadPoolExecutor\ndef f(xs):\n    pool = ThreadPoolExecutor(2)\n"
        "    pool.shutdown()\n    pool.submit(print, xs)\n"
    ),
    "P01e ThreadPool de multiprocessing.pool": (
        "from multiprocessing.pool import ThreadPool\ndef f(xs):\n    pool = ThreadPool(2)\n    pool.terminate()\n"
    ),
    "P02 isinstance con asyncpg.pgproto.pgproto.UUID": (
        "import asyncpg\ndef f(v):\n    return isinstance(v, asyncpg.pgproto.pgproto.UUID)\n"
    ),
    "P02b from asyncpg.pgproto.pgproto import UUID": (
        "from asyncpg.pgproto.pgproto import UUID\ndef f(v):\n    return isinstance(v, UUID)\n"
    ),
    "P02c asyncpg.types.Range": "import asyncpg\ndef f(v):\n    return isinstance(v, asyncpg.types.Range)\n",
    "P14 variable spool con .execute": "def f(spool):\n    return spool.execute('select 1')\n",
    "P14b carpool, pooling, poolside": (
        "async def f(carpool, pooling, poolside):\n    await carpool.fetch('select 1')\n    pooling.terminate()\n"
        "    await poolside.execute('select 1')\n"
    ),
    "P14c atributo self.spool": "class R:\n    async def f(self):\n        return await self.spool.fetch('select 1')\n",
    "P06 configuración pool_max": "def f(config):\n    return config.pool_max + 1\n",
    "P15 anotar con asyncpg.Pool sin usar el pool": (
        "import asyncpg\nasync def f(r: asyncpg.Pool, sesion):\n    async with contexto_de_usuario(r, sesion) as bd:\n"
        "        return await bd.fetch('select 1')\n"
    ),
    "P16 una función propia llamada release o terminate de otro objeto": (
        "def f(semaforo, proceso):\n    semaforo.release()\n    proceso.terminate()\n"
    ),
}


@pytest.mark.parametrize("codigo", list(SIN_FALSA_ALARMA_R5.values()), ids=list(SIN_FALSA_ALARMA_R5))
def test_el_candado_no_da_falsa_alarma_con_las_formas_de_la_ronda_5(codigo: str) -> None:
    assert revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO) == []


def test_un_pool_de_la_base_con_el_nombre_de_uno_ajeno_sigue_siendo_pool() -> None:
    """Quien primero guarda un ``multiprocessing.Pool`` en ``pool`` y luego le asigna un pool de la base no escapa."""
    codigo = (
        "from multiprocessing import Pool\n"
        "async def f(dsn):\n    pool = Pool(2)\n    pool = await crear_pool(dsn)\n"
        "    return await pool.fetch('select 1')\n"
    )
    assert any("sobre el pool" in h.regla for h in revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO))


@pytest.mark.parametrize(
    ("nombre", "es_pool"),
    [
        ("pool", True),
        ("_pool", True),
        ("mi_pool", True),
        ("pool_bd", True),
        ("db_pool_principal", True),
        ("Pool", True),
        ("miPool", True),
        ("pools", True),
        ("spool", False),
        ("carpool", False),
        ("pooling", False),
        ("poolside", False),
        ("pool_max_conexiones_x".replace("pool", "swimming"), False),
        ("", False),
    ],
)
def test_pool_cuenta_solo_como_palabra_del_nombre(nombre: str, es_pool: bool) -> None:
    assert _es_nombre_de_pool(nombre) is es_pool


# Formas de un pool con OTRO nombre y SIN anotar (el validador, C01 a C03, C07 a C10, C12 y C14): el candado no puede
# distinguir un pool de cualquier objeto con un método ``fetch``; queda como LÍMITE CONOCIDO (``xfail`` estricto) y las
# barreras son las de siempre: revisión del PR, tipos (mypy estricto exige anotar el parámetro) y los permisos de
# ce_app.
LIMITES_DEL_POOL_SIN_ANOTAR = {
    "C01 pool recibido como parámetro con otro nombre y sin anotar": (
        "async def f(recursos):\n    return await recursos.fetch('select 1')\n"
    ),
    "C02 pool guardado en app.state con otro nombre": (
        "async def f(request):\n    return await request.app.state.bd.fetchval('select 1')\n"
    ),
    "C03 acquire sobre un pool con otro nombre": (
        "async def f(conexiones):\n    async with conexiones.acquire() as c:\n"
        "        return await c.fetchval('select 1')\n"
    ),
    "C07 pool desde un diccionario": "async def f(recursos):\n    return await recursos['pool'].fetch('select 1')\n",
    "C08 pool como atributo de otro objeto con otro nombre": (
        "class R:\n    async def f(self):\n        return await self.bd.fetch('select 1')\n"
    ),
    "C10 copy.copy del objeto de la puerta": (
        "import copy\nasync def f(bd):\n    otro = copy.copy(bd)\n    return await otro.fetch('select 1')\n"
    ),
}


@pytest.mark.parametrize(
    "codigo",
    [
        pytest.param(c, marks=pytest.mark.xfail(strict=True, reason="límite conocido: pool con otro nombre sin anotar"))
        for c in LIMITES_DEL_POOL_SIN_ANOTAR.values()
    ],
    ids=list(LIMITES_DEL_POOL_SIN_ANOTAR),
)
def test_limites_conocidos_del_pool_con_otro_nombre_sin_anotar(codigo: str) -> None:
    hallazgos = revisar_codigo(codigo, ARCHIVO_DE_UN_MODULO)
    assert [h for h in hallazgos if "sobre el pool" in h.regla or "acquire" in h.regla], (
        "no se detecta (límite conocido)"
    )
