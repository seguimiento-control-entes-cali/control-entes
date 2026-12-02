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

Endurecido por el validador (2-dic-2026), porque estas formas pasaban sin aviso y PostgreSQL 17 las ejecutó: comentarios
de SQL entre palabras (``set/**/role``), identificadores con escapes ``U&"..."`` (cambian ``request.jwt.claim.sub`` sin
escribirlo), bloques ``do`` con SQL dinámico partido, ``commit``/``rollback`` del llamador (confirman sin la
verificación final), ``pg_settings``, la consulta como argumento con nombre (``query=``), ``getattr`` y los métodos
``prepare``, ``cursor``, ``fetchmany`` y ``copy_from_query``. Los candados son contra errores, no contra código
malicioso: la barrera real sigue siendo la base (rol sin permisos, RLS y la verificación de identidad al empezar y
antes de confirmar).

La última prueba SIEMBRA ejemplos prohibidos en una copia del árbol y comprueba que el candado los detecta.
"""

from __future__ import annotations

import ast
import re
import shutil
from dataclasses import dataclass
from pathlib import Path

import pytest

from tests.conftest import RAIZ_BACKEND

CODIGO = RAIZ_BACKEND / "src" / "control_entes"
PUERTA_UNICA = "core/contexto_bd.py"
PUEDEN_USAR_LA_MARCA = {"core/contexto_bd.py", "core/bd.py"}
MARCA = "sql-literal-ok"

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


def _constantes_de_modulo(arbol: ast.Module) -> set[str]:
    nombres: set[str] = set()
    for nodo in arbol.body:
        if isinstance(nodo, ast.Assign) and _es_texto(nodo.value):
            nombres.update(t.id for t in nodo.targets if isinstance(t, ast.Name))
        elif (
            isinstance(nodo, ast.AnnAssign)
            and nodo.value is not None
            and _es_texto(nodo.value)
            and isinstance(nodo.target, ast.Name)
        ):
            nombres.add(nodo.target.id)
    return nombres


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
        if _es_texto(nodo) and id(nodo) not in docs and archivo != PUERTA_UNICA:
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
            #    y nada de llamar a esos métodos por getattr
            if isinstance(f, ast.Name) and f.id == "getattr" and len(nodo.args) >= 2:
                metodo = nodo.args[1]
                if not _es_texto(metodo) or str(metodo.value) in METODOS_DE_CONSULTA:  # type: ignore[attr-defined]
                    hallazgos.append(Hallazgo(archivo, nodo.lineno, "getattr() sobre un método de consulta"))
            con_nombre = [k.value for k in nodo.keywords if k.arg == "query"]
            if isinstance(f, ast.Attribute) and f.attr in METODOS_DE_CONSULTA and (nodo.args or con_nombre):
                primero = nodo.args[0] if nodo.args else con_nombre[0]
                literal = _es_texto(primero) or (isinstance(primero, ast.Name) and primero.id in constantes)
                marcada = MARCA in lineas[nodo.lineno - 1]
                if marcada and archivo not in PUEDEN_USAR_LA_MARCA:
                    hallazgos.append(
                        Hallazgo(archivo, nodo.lineno, f"la marca «{MARCA}» solo vale en bd.py y contexto_bd.py")
                    )
                elif not literal and not marcada:
                    hallazgos.append(Hallazgo(archivo, nodo.lineno, f"{f.attr}() con una consulta que no es literal"))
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
]


@pytest.mark.parametrize(("linea", "regla"), PROHIBIDOS, ids=[p[1] + " | " + p[0][:40] for p in PROHIBIDOS])
def test_el_candado_detecta_cada_ejemplo_prohibido(linea: str, regla: str) -> None:
    codigo = f"async def f(con, v, tabla, identificador, consulta_que_llega_de_fuera, cache, construir):\n    {linea}\n"
    hallazgos = revisar_codigo(codigo, "modules/ejemplo/infraestructura/repositorio.py")
    assert any(regla in h.regla for h in hallazgos), [str(h) for h in hallazgos]


PERMITIDOS = [
    'await con.fetch("select * from public.requerimientos where id = $1", rid)',
    'CONSULTA = "select 1"\nasync def f(con):\n    await con.fetch(CONSULTA)',
    'async def f(con):\n    """Menciona set_config( y request.jwt y set role."""\n    await con.execute("select 1")',
    'MENSAJE = f"Falta el valor {1}"',  # f-string que no es SQL
    'async def f(con):\n    # set_config( en un comentario no cuenta\n    await con.execute("select 1")',
    'async def f(con):\n    await con.execute("savepoint s")\n    await con.execute("rollback to savepoint s")',
    'MENSAJE = "Fecha de fin (end) del plan; se revisa al comenzar (begin no es SQL aquí)"',
    'async def f(con):\n    await con.fetch(query="select 1")',
]


@pytest.mark.parametrize("codigo", PERMITIDOS)
def test_el_candado_no_da_falsas_alarmas_con_codigo_correcto(codigo: str) -> None:
    assert revisar_codigo(codigo, "modules/ejemplo/infraestructura/repositorio.py") == []


def test_dentro_de_la_puerta_unica_se_permiten_las_palabras_pero_no_el_sql_armado() -> None:
    bien = "async def f(con, v):\n    await con.fetchval(\"select set_config('request.jwt.claims', $1, true)\", v)\n"
    assert revisar_codigo(bien, PUERTA_UNICA) == []
    mal = 'async def f(con, v):\n    await con.execute(f"set local role {v}")\n'
    assert "SQL armado con f-string: use parámetros" in [h.regla for h in revisar_codigo(mal, PUERTA_UNICA)]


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
        '    return await con.fetch(f"select * from {tabla}")\n',
        encoding="utf-8",
    )
    reglas = {h.regla for h in revisar_arbol(copia)}
    assert "«set role» fuera de core/contexto_bd.py" in reglas
    assert "SQL armado con f-string: use parámetros" in reglas
    assert "SQL armado con + o %: use parámetros" in reglas
