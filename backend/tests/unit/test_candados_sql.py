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

Los candados son contra errores y contra código descuidado del propio backend, no contra un programador que quiera
engañarlos a propósito (el usuario final NUNCA controla texto SQL). La barrera real es la base: rol sin permisos, RLS,
verificación de identidad al empezar y antes de confirmar y ``DISCARD ALL`` al devolver la conexión.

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
# Internos de ConexionUsuario y de contexto_bd: solo contexto_bd.py los toca (p. ej. para apagar la revisión de SQL)
ATRIBUTOS_INTERNOS = {
    "_conexion",
    "_viva",
    "_cerrar",
    "_activa",
    "_revisar_sql",
    "_REVISAR_SQL_POR_DEFECTO",
}
LLAMADAS_DINAMICAS = {"eval", "exec", "compile", "globals", "__import__"}

PROHIBIDOS_FUERA_DE_LA_PUERTA = {
    # «role» también entre comillas: PostgreSQL 17 acepta set local "role" = ... y reset "role" (validador, 2-dic-2026)
    "set role": re.compile(r"\bset\s+(local\s+|session\s+)?\"?role\b", re.IGNORECASE),
    "set session authorization": re.compile(r"\bset\s+(local\s+|session\s+)?session\s+authorization\b", re.IGNORECASE),
    "reset role": re.compile(r"\breset\s+\"?(role|session\s+authorization)\b", re.IGNORECASE),
    # sin exigir el paréntesis: "set_config"(...) entre comillas también es una llamada válida
    "set_config(": re.compile(r"\bset_config\b", re.IGNORECASE),
    "request.jwt": re.compile(r"request\.jwt", re.IGNORECASE),
    "pm.interno": re.compile(r"\bpm\.interno\b", re.IGNORECASE),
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
        elif isinstance(nodo, ast.Attribute) and nodo.attr in ATRIBUTOS_INTERNOS and archivo != PUERTA_UNICA:
            hallazgos.append(Hallazgo(archivo, nodo.lineno, f"acceso a «{nodo.attr}» (interno de ConexionUsuario)"))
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
    for nombre in ("set_config(", "set local role", "request.jwt", "pm.interno"):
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
    ("await con.fetch(bd._conexion)", "acceso a «_conexion»"),
    ("x = bd._viva()", "acceso a «_viva»"),
    ("async with contexto_de_usuario(pool, sesion, revisar_sql=False) as bd: pass", "revisar_sql=... solo se usa"),
    ("contexto_bd._REVISAR_SQL_POR_DEFECTO = False", "acceso a «_REVISAR_SQL_POR_DEFECTO»"),
    ("bd._revisar_sql = False", "acceso a «_revisar_sql»"),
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
    "CTE con lista de columnas no se admite (ambigua con una llamada)": "with t (a) as (select 1) select * from t",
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
