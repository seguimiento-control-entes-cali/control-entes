"""Genera ``core/esquema_conocido.py``: tablas, vistas y columnas del esquema ``public`` (ronda 4, B-22c).

Para qué sirve. La regla 7 de la lista blanca de SQL (``core/sql_permitido.py``) acepta ``alias.nombre`` SOLO si
``nombre`` es una columna conocida del esquema (o, con ``public.nombre``, una tabla o vista conocida). Esa lista se saca
de ``supabase/huella_esquema.json``, la huella del esquema que ``npm run bd:huella`` calcula instalando
``supabase/00_instalar_todo.sql`` en PostgreSQL local y que la integración continua (``bd:huella:revisar``) obliga a
mantener al día. Así la lista no se escribe a mano: si un script nuevo agrega una columna, la huella cambia y esta
herramienta regenera la lista.

Qué se toma de la huella:

* ``columnas`` (tablas ordinarias y particionadas) y ``vistas`` (vistas y vistas materializadas, con sus columnas);
* las columnas de salida de las funciones que devuelven ``TABLE(...)`` (p. ej. ``verificar_cadena_auditoria()``, que se
  usa como ``select s.ok from public.verificar_cadena_auditoria() s``), tomadas del campo ``devuelve``.

Uso (desde ``backend/``)::

    uv run python -m control_entes.herramientas.esquema_conocido            # reescribe core/esquema_conocido.py
    uv run python -m control_entes.herramientas.esquema_conocido --revisar  # solo compara; sale con 1 si no coincide

Dos pruebas vigilan la lista: ``tests/unit/test_esquema_conocido.py`` (la huella del repositorio y el módulo coinciden)
y ``tests/integracion/test_esquema_conocido_en_bd.py`` (el módulo coincide con el esquema realmente instalado en
PostgreSQL, y ninguna columna se llama como una función peligrosa).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

RAIZ_REPOSITORIO = Path(__file__).resolve().parents[4]
RUTA_HUELLA = RAIZ_REPOSITORIO / "supabase" / "huella_esquema.json"
RUTA_MODULO = Path(__file__).resolve().parents[1] / "core" / "esquema_conocido.py"

ENCABEZADO = '''"""Nombres de tablas, vistas y columnas del esquema ``public`` (GENERADO: no se edita a mano).

Lo genera ``control_entes/herramientas/esquema_conocido.py`` a partir de ``supabase/huella_esquema.json``. Para volver a
generarlo (cuando un script nuevo de ``supabase/`` cambie el esquema y se regenere la huella)::

    uv run python -m control_entes.herramientas.esquema_conocido

Lo usa la regla 7 de ``core/sql_permitido.py``: ``alias.nombre`` solo se acepta si ``nombre`` es una columna de esta
lista. Las pruebas ``tests/unit/test_esquema_conocido.py`` y ``tests/integracion/test_esquema_conocido_en_bd.py``
fallan si la lista no coincide con la huella o con el esquema instalado en PostgreSQL.
"""

from __future__ import annotations

from typing import Final
'''


def _partir_en_comas(texto: str) -> list[str]:
    """Parte por las comas de primer nivel (las de ``numeric(10,2)`` quedan dentro de su elemento)."""
    partes: list[str] = []
    profundidad = 0
    actual: list[str] = []
    for c in texto:
        if c == "(":
            profundidad += 1
        elif c == ")":
            profundidad -= 1
        if c == "," and profundidad == 0:
            partes.append("".join(actual).strip())
            actual = []
        else:
            actual.append(c)
    final = "".join(actual).strip()
    if final:
        partes.append(final)
    return partes


def columnas_de_resultado(devuelve: str) -> list[str]:
    """Nombres de las columnas de ``TABLE(a tipo, b tipo...)``; lista vacía si la función devuelve otra cosa."""
    if not (devuelve.startswith("TABLE(") and devuelve.endswith(")")):
        return []
    nombres: list[str] = []
    for elemento in _partir_en_comas(devuelve[len("TABLE(") : -1]):
        nombre = elemento.split(None, 1)[0]
        if nombre.startswith('"') or not nombre.isidentifier():
            raise ValueError(f"nombre de columna de resultado no admitido: {nombre!r} en {devuelve!r}")
        nombres.append(nombre)
    return nombres


def esquema_de_la_huella(huella: dict[str, Any]) -> tuple[dict[str, list[str]], list[str]]:
    """(columnas de cada tabla o vista, columnas de salida de las funciones), todo ordenado."""
    relaciones: dict[str, set[str]] = {t["tabla"]: set() for t in huella["tablas"]}
    for c in huella["columnas"]:
        relaciones.setdefault(c["tabla"], set()).add(c["columna"])
    for v in huella["vistas"]:
        relaciones.setdefault(v["vista"], set()).update(v["columnas"] or [])
    de_funciones: set[str] = set()
    for f in huella["funciones"]:
        de_funciones.update(columnas_de_resultado(f["devuelve"]))
    return {r: sorted(c) for r, c in sorted(relaciones.items())}, sorted(de_funciones)


def _como_tupla(nombre: str, valores: list[str], sangria: str = "") -> list[str]:
    lineas = [f"{sangria}{nombre} = ("]
    lineas += [f'{sangria}    "{v}",' for v in valores]
    lineas.append(f"{sangria})")
    return lineas


def texto_del_modulo(huella: dict[str, Any]) -> str:
    """Contenido de ``core/esquema_conocido.py``. Ya con el formato de ``ruff format``: no hace falta formatearlo."""
    relaciones, de_funciones = esquema_de_la_huella(huella)
    cuerpo: list[str] = [ENCABEZADO, "# nombre de tabla o vista -> sus columnas"]
    cuerpo.append("_COLUMNAS_POR_RELACION_TEXTO: Final = {")
    for relacion, columnas in relaciones.items():
        cuerpo.append(f'    "{relacion}": (')
        cuerpo += [f'        "{c}",' for c in columnas]
        cuerpo.append("    ),")
    cuerpo.append("}")
    cuerpo.append("")
    cuerpo.append("# columnas de salida de las funciones de public que devuelven TABLE(...)")
    cuerpo += _como_tupla("_COLUMNAS_DE_FUNCIONES_TEXTO: Final", de_funciones)
    cuerpo.append("")
    cuerpo.append("COLUMNAS_POR_RELACION: Final = {r: frozenset(c) for r, c in _COLUMNAS_POR_RELACION_TEXTO.items()}")
    cuerpo.append("RELACIONES: Final = frozenset(COLUMNAS_POR_RELACION)")
    cuerpo.append("COLUMNAS_DE_FUNCIONES: Final = frozenset(_COLUMNAS_DE_FUNCIONES_TEXTO)")
    cuerpo.append("COLUMNAS_CONOCIDAS: Final = (")
    cuerpo.append(
        "    frozenset(c for columnas in COLUMNAS_POR_RELACION.values() for c in columnas) | COLUMNAS_DE_FUNCIONES"
    )
    cuerpo.append(")")
    return "\n".join(cuerpo) + "\n"


def leer_huella() -> dict[str, Any]:
    datos = json.loads(RUTA_HUELLA.read_text(encoding="utf-8"))
    if not isinstance(datos, dict):
        raise ValueError("supabase/huella_esquema.json no es un objeto JSON")
    return datos


def main(argumentos: list[str] | None = None) -> int:
    revisar = "--revisar" in (sys.argv[1:] if argumentos is None else argumentos)
    nuevo = texto_del_modulo(leer_huella())
    if revisar:
        actual = RUTA_MODULO.read_text(encoding="utf-8") if RUTA_MODULO.exists() else ""
        if actual == nuevo:
            print("core/esquema_conocido.py está al día con supabase/huella_esquema.json.")
            return 0
        print(
            "core/esquema_conocido.py está desactualizado: ejecute  "
            "uv run python -m control_entes.herramientas.esquema_conocido"
        )
        return 1
    RUTA_MODULO.write_text(nuevo, encoding="utf-8", newline="\n")
    print(f"Escrito {RUTA_MODULO}")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
