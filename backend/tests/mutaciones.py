"""Mutaciones del bloque B1 (ronda 5, observación O-2 del validador de la ronda 4).

QUÉ ES. Una «mutación» cambia una línea del código (o de un candado) para estropearlo a propósito, corre las pruebas que
deben notarlo y lo deja como estaba. Si las pruebas FALLAN, la mutación fue DETECTADA (las pruebas sirven); si PASAN, no
(esa regla no la vigila ninguna prueba).

POR QUÉ ESTE SCRIPT. La evidencia de la ronda 4 (``.validacion/ronda4/mutaciones.txt``) decía «DETECTADA | no tests ran»
para M1 a M3: el programa contaba como detectada cualquier salida distinta de cero, y pytest sale con código 5 cuando NO
corre ninguna prueba. Aquí la clasificación exige que pytest haya EJECUTADO pruebas:

* ``DETECTADA``: pytest salió con 1, hubo al menos una prueba fallida y al menos una ejecutada;
* ``NO DETECTADA``: pytest salió con 0 y pasó al menos una prueba;
* ``SIN PRUEBAS``: pytest no ejecutó ninguna (ruta mal escrita, filtro vacío, todas omitidas): la mutación NO cuenta;
* ``ERROR DE EJECUCIÓN``: el código mutado ya no se puede ni importar (no es una prueba que falle: tampoco cuenta);
* ``OMITIDA``: faltan la base de pruebas o PGlite que esa mutación necesita.

El CONTROL (M0 para pytest, M0b para Node/PGlite) corre, sin mutar nada, la UNIÓN de las pruebas que usan las demás
mutaciones (ronda 6; antes M0 corría solo 3 archivos y una prueba rota en otro no se notaba): debe dar NO DETECTADA.

Además, cada mutación exige que el texto a cambiar aparezca EXACTAMENTE una vez (si el código cambió y ya no aparece, se
dice «NO ENCONTRADO» en lugar de dar por buena una mutación vacía), y el archivo se restaura siempre (también si algo
falla) y se comprueba que quedó idéntico.

USO (desde ``backend/``; PostgreSQL de prueba y PGlite como en ``docs/backend/``)::

    CE_PG_ADMIN_URL=postgresql://postgres@127.0.0.1:54329/postgres CE_EXIGIR_BD=1 CE_PGLITE=<carpeta frontend> \\
        uv run python -m tests.mutaciones            # todas
    uv run python -m tests.mutaciones M0 M12 M13     # solo esas

Nunca toca Supabase ni datos reales: solo archivos del repositorio y la base temporal de pruebas.
"""

from __future__ import annotations

import io
import os
import re
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

RAIZ_BACKEND = Path(__file__).resolve().parents[1]
RAIZ_REPOSITORIO = RAIZ_BACKEND.parent
SQL_PERMITIDO = RAIZ_BACKEND / "src/control_entes/core/sql_permitido.py"
ESQUEMA_CONOCIDO = RAIZ_BACKEND / "src/control_entes/core/esquema_conocido.py"
CANDADO = RAIZ_BACKEND / "tests/unit/test_candados_sql.py"
PRUEBA_COINCIDENCIAS = RAIZ_BACKEND / "tests/integracion/test_esquema_conocido_en_bd.py"
SCRIPT_37 = RAIZ_REPOSITORIO / "supabase/37_rol_aplicacion.sql"

UNITARIAS_REGLA_7 = [
    "tests/unit/test_sql_regla7.py",
    "tests/unit/test_esquema_conocido.py",
    "tests/unit/test_candados_sql.py",
]
UNITARIAS_PALABRAS = ["tests/unit/test_sql_palabras_con_parentesis.py", "tests/unit/test_candados_sql.py"]
PALABRAS_EN_BD = "tests/integracion/test_sql_palabras_en_bd.py"
DIFERENCIAL_EN_BD = "tests/integracion/test_sql_diferencial_en_bd.py"
NOTACION_EN_BD = "tests/integracion/test_sql_notacion_de_atributo.py"
ESQUEMA_EN_BD = "tests/integracion/test_esquema_conocido_en_bd.py"
ROL_EN_BD = "tests/integracion/test_rol_aplicacion.py"
PRUEBA_PGLITE_37 = "tests/rol-aplicacion.test.mjs"


@dataclass(frozen=True, slots=True)
class Mutacion:
    """``viejo`` debe aparecer una sola vez en ``archivo``; se cambia por ``nuevo`` y se corren ``pruebas``
    (rutas de pytest, o de una prueba de Node si ``con_node``)."""

    id: str
    descripcion: str
    archivo: Path
    viejo: str
    nuevo: str
    pruebas: list[str]
    necesita_base: bool = False
    con_node: bool = False
    detalle: list[str] = field(default_factory=list)


MUTACIONES: list[Mutacion] = [
    # --- ronda 4 (N2, regla 7, candado) ---
    Mutacion(
        "M1",
        "regla 7: no exigir palabra antes del punto",
        SQL_PERMITIDO,
        'if antes is None or antes.tipo != "palabra":',
        "if antes is None:",
        UNITARIAS_REGLA_7,
    ),
    Mutacion(
        "M2",
        "regla 7: aceptar cualquier nombre tras el punto",
        SQL_PERMITIDO,
        "if nombre in _NOMBRES_TRAS_UN_PUNTO or",
        "if True or",
        UNITARIAS_REGLA_7,
    ),
    Mutacion(
        "M3",
        "regla 7: sin la excepción de .*",
        SQL_PERMITIDO,
        'if _es_simbolo(despues, "*"):',
        "if False:",
        UNITARIAS_REGLA_7,
    ),
    Mutacion(
        "M4",
        "módulo generado sin la columna «path» (unitaria y PostgreSQL)",
        ESQUEMA_CONOCIDO,
        '        "path",\n',
        "",
        ["tests/unit/test_esquema_conocido.py", ESQUEMA_EN_BD],
        necesita_base=True,
    ),
    Mutacion(
        "M5",
        "candado: es_tipo_de_asyncpg siempre verdadero",
        CANDADO,
        "return nombre in TIPOS_DE_ASYNCPG or nombre.endswith(SUFIJOS_DE_TIPOS_DE_ASYNCPG)",
        "return True",
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M6",
        "candado: sin METODOS_DEL_POOL",
        CANDADO,
        "elif nodo.attr in METODOS_DE_CONSULTA | METODOS_DEL_POOL:",
        "elif nodo.attr in METODOS_DE_CONSULTA:",
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M7",
        "candado: es_interno siempre falso",
        CANDADO,
        "return nombre.startswith(PREFIJO_DE_INTERNOS) or nombre in INTERNOS_SIN_PREFIJO",
        "return False",
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M8",
        "candado: sin la detección de bytes.decode()",
        CANDADO,
        'and funcion.attr == "decode"',
        'and funcion.attr == "decode_xx"',
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M9",
        "candado: pool solo por nombre, sin alias",
        CANDADO,
        "return bool(nombre) and (nombre in pools or (_es_nombre_de_pool(nombre) and nombre not in ajenos))",
        "return bool(nombre) and _es_nombre_de_pool(nombre)",
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M10",
        "candado: sin la regla asyncpg.<atributo> fuera de core",
        CANDADO,
        "and not es_ruta_de_tipo_de_asyncpg(cadena[1])",
        "and False",
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M11",
        "script 37: sin lower() en pm.% (PostgreSQL)",
        SCRIPT_37,
        "lower(split_part(c, '=', 1)) like 'pm.%'",
        "split_part(c, '=', 1) like 'pm.%'",
        [ROL_EN_BD],
        necesita_base=True,
    ),
    # --- ronda 5, O-1: palabras de sintaxis con paréntesis ---
    Mutacion(
        "M12",
        "O-1: «ts_stat» agregada a PALABRAS_CON_PARENTESIS (la mutación del validador)",
        SQL_PERMITIDO,
        '        "as",\n        "for",\n',
        '        "as",\n        "for",\n        "ts_stat",\n',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M12b",
        "O-1: «ts_stat» agregada, solo la prueba contra PostgreSQL",
        SQL_PERMITIDO,
        '        "as",\n        "for",\n',
        '        "as",\n        "for",\n        "ts_stat",\n',
        [PALABRAS_EN_BD],
        necesita_base=True,
    ),
    Mutacion(
        "M13",
        "O-1: like se acepta en cualquier lugar",
        SQL_PERMITIDO,
        '"like": _contexto_like,',
        '"like": lambda tokens, k: True,',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M14",
        "O-1: set se acepta en cualquier lugar",
        SQL_PERMITIDO,
        '"set": _contexto_set,',
        '"set": lambda tokens, k: True,',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M15",
        "O-1: join se acepta en cualquier lugar",
        SQL_PERMITIDO,
        '"join": _contexto_join,',
        '"join": lambda tokens, k: True,',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M16",
        "O-1: over se acepta en cualquier lugar",
        SQL_PERMITIDO,
        '"over": _contexto_tras_parentesis,',
        '"over": lambda tokens, k: True,',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M17",
        "O-1: is vuelve a aceptarse como palabra de sintaxis",
        SQL_PERMITIDO,
        '        "as",\n        "for",\n',
        '        "as",\n        "for",\n        "is",\n',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M18",
        "O-1: «not like» sin mirar lo que hay antes del not",
        SQL_PERMITIDO,
        "        antes = k - 2\n    return _termina_una_expresion(tokens, antes)",
        "        antes = k - 1\n    return _termina_una_expresion(tokens, antes)",
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M19",
        "O-1: «select» deja de ser palabra que no termina una expresión",
        SQL_PERMITIDO,
        "PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION: Final = PALABRAS_DE_POSTGRESQL - PALABRAS_DE_VALOR - PALABRAS_DE_TIPO",
        "PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION: Final = PALABRAS_DE_POSTGRESQL - PALABRAS_DE_VALOR - PALABRAS_DE_TIPO"
        ' - {"select"}',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M20",
        "O-1: «zone» deja de ser palabra que no termina una expresión",
        SQL_PERMITIDO,
        "PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION: Final = PALABRAS_DE_POSTGRESQL - PALABRAS_DE_VALOR - PALABRAS_DE_TIPO",
        "PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION: Final = PALABRAS_DE_POSTGRESQL - PALABRAS_DE_VALOR - PALABRAS_DE_TIPO"
        ' - {"zone"}',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M21",
        "O-1: «not» tras «as» no se exige para materialized",
        SQL_PERMITIDO,
        '        return _es_palabra(_anterior(tokens, k, 2), "as")\n    return _es_palabra(anterior, "as")',
        '        return True\n    return _es_palabra(anterior, "as")',
        UNITARIAS_PALABRAS,
    ),
    # --- ronda 5, O-5: lista de columnas de una CTE ---
    Mutacion(
        "M22",
        "O-5: la lista de columnas de una CTE ya no se reconoce",
        SQL_PERMITIDO,
        '    if k < 1 or not _es_palabra(tokens[0], "with"):\n        return False',
        "    return False",
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M23",
        "O-5: una llamada con aspecto de CTE se acepta (sin mirar la consulta principal)",
        SQL_PERMITIDO,
        "                if t.valor.lower() in _SENTENCIAS_PRINCIPALES:\n                    return False",
        "                pass",
        UNITARIAS_PALABRAS,
    ),
    # --- ronda 5, O-3: coincidencias columna = función ---
    Mutacion(
        "M24",
        "O-3: una columna conocida nueva se llama como una función estable (to_regclass)",
        ESQUEMA_CONOCIDO,
        '    "total",\n)\n\nCOLUMNAS_POR_RELACION',
        '    "total",\n    "to_regclass",\n)\n\nCOLUMNAS_POR_RELACION',
        [
            f"{ESQUEMA_EN_BD}::test_toda_coincidencia_entre_una_columna_conocida_y_una_funcion_es_inmutable_y_esta_revisada"
        ],
        necesita_base=True,
    ),
    Mutacion(
        "M25",
        "O-3: «sha256» sale de la lista de coincidencias revisadas",
        PRUEBA_COINCIDENCIAS,
        '    "sha256": "pg_catalog.sha256(bytea): suma de verificación, inmutable",\n',
        "",
        [
            f"{ESQUEMA_EN_BD}::test_toda_coincidencia_entre_una_columna_conocida_y_una_funcion_es_inmutable_y_esta_revisada"
        ],
        necesita_base=True,
    ),
    Mutacion(
        "M26",
        "O-3: se aceptan también las funciones ESTABLES (solo inmutables)",
        PRUEBA_COINCIDENCIAS,
        'return [r for r in filas if r["volatilidad"] != "i" or r["security_definer"]]',
        'return [r for r in filas if r["volatilidad"] not in "is" or r["security_definer"]]',
        [f"{ESQUEMA_EN_BD}::test_la_comprobacion_de_coincidencias_si_ve_una_funcion_peligrosa"],
        necesita_base=True,
    ),
    # --- ronda 5, O-4: candado del pool ---
    Mutacion(
        "M27",
        "O-4: «pool» vuelve a buscarse por subcadena",
        CANDADO,
        'return "pool" in palabras or "pools" in palabras',
        'return "pool" in nombre.lower()',
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M28",
        "O-4: las anotaciones asyncpg.Pool no cuentan",
        CANDADO,
        "    for n in ast.walk(anotacion):\n        if isinstance(n, ast.Constant) and isinstance(n.value, str):",
        "    for n in []:\n        if isinstance(n, ast.Constant) and isinstance(n.value, str):",
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M29",
        "O-4: se permite importar core.bd en cualquier archivo",
        CANDADO,
        "puede_importar_core_bd = en_core or archivo == PUEDEN_IMPORTAR_CORE_BD",
        "puede_importar_core_bd = True",
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M30",
        "O-4: multiprocessing.Pool cuenta como pool de la base",
        CANDADO,
        'return _ruta_resuelta(valor.func, modulos).split(".")[0] in MODULOS_CON_OTROS_POOLS',
        'return _ruta_resuelta(valor.func, modulos).split(".")[0] in ()',
        ["tests/unit/test_candados_sql.py"],
    ),
    Mutacion(
        "M31",
        "O-4: asyncpg.pgproto.pgproto.UUID deja de admitirse",
        CANDADO,
        '    if ruta[0] == "pgproto" and ultimo == "UUID":\n        return True',
        "    if False:\n        return True",
        ["tests/unit/test_candados_sql.py"],
    ),
    # --- ronda 5, O-6: script 37 ---
    Mutacion(
        "M32",
        "O-6: el 37 deja de rechazar timezone y datestyle (PostgreSQL)",
        SCRIPT_37,
        ", 'timezone', 'datestyle')",
        ")",
        [ROL_EN_BD],
        necesita_base=True,
    ),
    Mutacion(
        "M33",
        "O-6: el 37 deja de rechazar timezone y datestyle (PGlite)",
        SCRIPT_37,
        ", 'timezone', 'datestyle')",
        ")",
        [PRUEBA_PGLITE_37],
        con_node=True,
    ),
    # --- ronda 6: palabras no reservadas, conflict, into y caracteres que no son ASCII ---
    Mutacion(
        "M34",
        "ronda 6: «first» sale de la lista de palabras de PostgreSQL (fetch first like(...))",
        SQL_PERMITIDO,
        '"first", ',
        "",
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M34b",
        "ronda 6: «first» sale de la lista; solo la prueba diferencial contra PostgreSQL",
        SQL_PERMITIDO,
        '"first", ',
        "",
        [DIFERENCIAL_EN_BD],
        necesita_base=True,
    ),
    Mutacion(
        "M35",
        "ronda 6: «next» sale de la lista de palabras de PostgreSQL (fetch next join(...))",
        SQL_PERMITIDO,
        '"next", ',
        "",
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M36",
        "ronda 6: conflict vuelve a aceptarse tras cualquier «on» (join ... on conflict(x))",
        SQL_PERMITIDO,
        '"conflict": _contexto_conflict,',
        '"conflict": lambda tokens, k: _es_palabra(_anterior(tokens, k), "on"),',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M36b",
        "ronda 6: conflict vuelve a aceptarse tras cualquier «on»; solo la prueba diferencial",
        SQL_PERMITIDO,
        '"conflict": _contexto_conflict,',
        '"conflict": lambda tokens, k: _es_palabra(_anterior(tokens, k), "on"),',
        [DIFERENCIAL_EN_BD],
        necesita_base=True,
    ),
    Mutacion(
        "M37",
        "ronda 6: conflict sin mirar los join entre el insert y el on",
        SQL_PERMITIDO,
        '            if palabra in ("join", "using"):\n                return False\n',
        "            if False:\n                return False\n",
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M38",
        "ronda 6: «insert into» se acepta aunque «insert» sea un alias (select ... into crea una tabla)",
        SQL_PERMITIDO,
        "if palabra in PALABRAS_DE_POSTGRESQL and palabra not in PREAMBULO_DE_CTE:",
        "if False:",
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M39",
        "ronda 6: se aceptan identificadores con caracteres que no son ASCII (signo Kelvin)",
        SQL_PERMITIDO,
        "    if no_ascii is not None:",
        "    if False:",
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M39b",
        "ronda 6: se aceptan identificadores con caracteres que no son ASCII; solo la prueba diferencial",
        SQL_PERMITIDO,
        "    if no_ascii is not None:",
        "    if False:",
        [DIFERENCIAL_EN_BD],
        necesita_base=True,
    ),
    Mutacion(
        "M40",
        "ronda 6: una palabra de PostgreSQL termina una expresión siempre (se pierde la regla del nombre calificado)",
        SQL_PERMITIDO,
        '    return _es_simbolo(anterior, ".") or _es_simbolo(anterior, "::")',
        "    return True",
        UNITARIAS_PALABRAS,
    ),
    # --- ronda 7: el «)» de ``distinct on (...)`` no termina una expresión ---
    Mutacion(
        "M41",
        "ronda 7: todo «)» termina una expresión otra vez (select distinct on (e.id) like(1))",
        SQL_PERMITIDO,
        "            return _cierra_un_grupo_que_termina_una_expresion(tokens, k)\n",
        "            return True\n",
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M41b",
        "ronda 7: todo «)» termina una expresión otra vez; solo la prueba diferencial contra PostgreSQL",
        SQL_PERMITIDO,
        "            return _cierra_un_grupo_que_termina_una_expresion(tokens, k)\n",
        "            return True\n",
        [DIFERENCIAL_EN_BD],
        necesita_base=True,
    ),
    Mutacion(
        "M42",
        "ronda 7: over, filter y overlaps vuelven a aceptarse tras cualquier «)» (sin mirar si termina una expresión)",
        SQL_PERMITIDO,
        '    return _es_simbolo(_anterior(tokens, k), ")") and _termina_una_expresion(tokens, k - 1)\n',
        '    return _es_simbolo(_anterior(tokens, k), ")")\n',
        UNITARIAS_PALABRAS,
    ),
    Mutacion(
        "M43",
        "ronda 7: un «)» sin su «(» vuelve a contar como final de expresión",
        SQL_PERMITIDO,
        "    if abre is None:\n        return False\n",
        "    if abre is None:\n        return True\n",
        UNITARIAS_PALABRAS,
    ),
]


def _controles() -> list[Mutacion]:
    """Los controles (M0 y M0b): el mismo texto, sin cambio, con la UNIÓN de las pruebas que usan las mutaciones. Si
    algo de esa unión falla sin ninguna mutación, el control lo dice y las demás corridas no se pueden creer (ronda 6:
    antes el control solo corría 3 archivos y una prueba rota en otro lugar pasaba inadvertida)."""
    de_pytest: list[str] = []
    for m in MUTACIONES:
        if not m.con_node:
            for p in m.pruebas:
                archivo = p.split("::")[0]
                if archivo not in de_pytest:
                    de_pytest.append(archivo)
    de_node = [p for m in MUTACIONES if m.con_node for p in m.pruebas]
    return [
        Mutacion(
            "M0",
            "sin mutación (control: todas las pruebas de las mutaciones de pytest, todas deben pasar)",
            SQL_PERMITIDO,
            "PRIMERAS_PALABRAS: Final",
            "PRIMERAS_PALABRAS: Final",
            de_pytest,
            necesita_base=True,
        ),
        Mutacion(
            "M0b",
            "sin mutación (control de las pruebas de Node/PGlite, deben pasar)",
            SQL_PERMITIDO,
            "PRIMERAS_PALABRAS: Final",
            "PRIMERAS_PALABRAS: Final",
            de_node,
            con_node=True,
        ),
    ]


CONTROLES: frozenset[str] = frozenset({"M0", "M0b"})
MUTACIONES[:0] = _controles()


# ---------------------------------------------------------------------------------------------------------------------
# Clasificación de la salida de pytest (probada en tests/unit/test_mutaciones.py)
# ---------------------------------------------------------------------------------------------------------------------
_CUENTA = re.compile(r"(\d+) (passed|failed|errors?|xfailed|xpassed|skipped|deselected|warnings?)")
_CLAVES = {"error": "errors", "errors": "errors", "warning": "warnings", "warnings": "warnings"}


def contar(salida: str) -> dict[str, int]:
    """Cuenta de la última línea de resumen de pytest («1 failed, 311 passed, 3 xfailed in 4.16s»). Sin resumen con
    números («no tests ran in 0.00s») devuelve un diccionario vacío."""
    for linea in reversed([x for x in salida.splitlines() if x.strip()]):
        encontradas = _CUENTA.findall(linea)
        if encontradas and " in " in linea:
            cuentas: dict[str, int] = {}
            for numero, palabra in encontradas:
                clave = _CLAVES.get(palabra, palabra)
                cuentas[clave] = cuentas.get(clave, 0) + int(numero)
            return cuentas
        if "no tests ran" in linea:
            return {}
    return {}


def clasificar_pytest(codigo: int, salida: str) -> str:
    """``DETECTADA``, ``NO DETECTADA``, ``SIN PRUEBAS``, ``ERROR DE EJECUCIÓN`` o ``INESPERADA`` (ver el inicio)."""
    cuentas = contar(salida)
    ejecutadas = sum(cuentas.get(k, 0) for k in ("passed", "failed", "xfailed", "xpassed"))
    if "no tests ran" in salida or codigo == 5 or (ejecutadas == 0 and cuentas.get("errors", 0) == 0):
        return "SIN PRUEBAS"
    if "error during collection" in salida or "errors during collection" in salida or codigo in (2, 3, 4):
        return "ERROR DE EJECUCIÓN"
    if codigo == 1 and cuentas.get("failed", 0) > 0 and ejecutadas > 0:
        return "DETECTADA"
    if codigo == 0 and cuentas.get("passed", 0) > 0:
        return "NO DETECTADA"
    return "INESPERADA"


def clasificar_node(codigo: int, salida: str) -> str:
    """Una prueba de Node (PGlite): pasa si imprime «OK: N verificaciones» con N > 0; falla si lanza AssertionError."""
    verificaciones = re.search(r"OK: (\d+) verificaciones", salida)
    if codigo == 0 and verificaciones and int(verificaciones.group(1)) > 0:
        return "NO DETECTADA"
    if codigo != 0 and "AssertionError" in salida:
        return "DETECTADA"
    if "OMITIDA" in salida:
        return "OMITIDA"
    return "INESPERADA"


def _entorno() -> dict[str, str]:
    entorno = dict(
        os.environ, PYTHONIOENCODING="utf-8", PYTHONPATH=os.pathsep.join([str(RAIZ_BACKEND / "src"), str(RAIZ_BACKEND)])
    )
    entorno.setdefault("CE_EXIGIR_BD", "1")
    return entorno


def ejecutar(mutacion: Mutacion) -> tuple[str, str]:
    """Aplica la mutación, corre las pruebas y restaura el archivo. Devuelve (clasificación, resumen)."""
    original = mutacion.archivo.read_bytes()
    texto = original.decode("utf-8")
    apariciones = texto.count(mutacion.viejo)
    if apariciones != 1:
        return "NO ENCONTRADO", f"el texto a mutar aparece {apariciones} veces (debe ser exactamente 1)"
    entorno = _entorno()
    if mutacion.necesita_base and not entorno.get("CE_PG_ADMIN_URL"):
        return "OMITIDA", "falta CE_PG_ADMIN_URL (base PostgreSQL de pruebas)"
    if mutacion.con_node and not entorno.get("CE_PGLITE"):
        return "OMITIDA", "falta CE_PGLITE (carpeta con PGlite)"
    mutacion.archivo.write_bytes(texto.replace(mutacion.viejo, mutacion.nuevo, 1).encode("utf-8"))
    try:
        if mutacion.con_node:
            r = subprocess.run(
                ["node", *[str(RAIZ_REPOSITORIO / p) for p in mutacion.pruebas]],  # noqa: S607
                cwd=RAIZ_REPOSITORIO,
                env=entorno,
                capture_output=True,
                text=True,
                encoding="utf-8",
                check=False,
            )
            salida = r.stdout + r.stderr
            return clasificar_node(r.returncode, salida), _resumen(salida)
        r = subprocess.run(
            [sys.executable, "-m", "pytest", "-q", "-x", "-p", "no:cacheprovider", *mutacion.pruebas],
            cwd=RAIZ_BACKEND,
            env=entorno,
            capture_output=True,
            text=True,
            encoding="utf-8",
            check=False,
        )
        salida = r.stdout + r.stderr
        return clasificar_pytest(r.returncode, salida), _resumen(salida)
    finally:
        mutacion.archivo.write_bytes(original)
        assert mutacion.archivo.read_bytes() == original, f"NO se restauró {mutacion.archivo}"


def _resumen(salida: str) -> str:
    lineas = [x for x in salida.splitlines() if x.strip()]
    fallida = next((x for x in lineas if x.startswith(("FAILED", "ERROR")) or "AssertionError" in x), "")
    ultima = lineas[-1] if lineas else "(sin salida)"
    return f"{ultima} | {fallida[:150]}"


def main(argumentos: list[str]) -> int:
    if isinstance(sys.stdout, io.TextIOWrapper):
        sys.stdout.reconfigure(encoding="utf-8")  # tildes y «» en la consola de Windows
    elegidas = [m for m in MUTACIONES if not argumentos or m.id in argumentos]
    esperado_ok = True
    for m in elegidas:
        clasificacion, resumen = ejecutar(m)
        print(f"[{m.id} {m.descripcion}] {clasificacion} | {resumen}", flush=True)
        if m.id in CONTROLES:
            esperado_ok = esperado_ok and clasificacion == "NO DETECTADA"
        elif clasificacion != "DETECTADA":
            esperado_ok = False
    return 0 if esperado_ok else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
