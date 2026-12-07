"""Guarda de B-27 (validación del PR #100, 6-dic-2026): ``tests/integracion/test_rls_por_el_backend.py`` repite, una
por una, las verificaciones de ``tests/rls.test.mjs`` y compara cada sección con ``TOTAL_JS`` (172 en total). Esa cifra
está escrita a mano: si alguien agrega, quita o cambia una verificación del JS (p. ej. el PR #94 con los scripts 39 y
40), la copia del backend seguiría con la versión vieja SIN que nada fallara.

Esta prueba (sin base, corre en todo equipo) fija la huella SHA-256 del JS con el que se escribió B-27. Si el JS cambia,
falla y obliga a revisar a propósito ``test_rls_por_el_backend.py`` (casos y ``TOTAL_JS``) y, después, actualizar aquí
la huella. ``scripts/detectar-cambios-backend.mjs`` hace correr las pruebas del backend cuando cambia el JS.
"""

from __future__ import annotations

import hashlib

from tests.conftest import RAIZ_REPOSITORIO
from tests.integracion.test_rls_por_el_backend import TOTAL_JS

RLS_JS = RAIZ_REPOSITORIO / "tests" / "rls.test.mjs"

# Huella del rls.test.mjs de origin/main b0b2d92 (el que repite B-27), con saltos de línea normalizados a «\n» (así
# da igual si git lo sacó con CRLF en Windows).
HUELLA_JS_REPETIDO = "839081519065c415c4fe2d5d12fb5a22a157095c8dfe3c2b7d4b6088528103ca"


def _huella(texto: str) -> str:
    return hashlib.sha256(texto.replace("\r\n", "\n").encode("utf-8")).hexdigest()


def test_el_js_es_el_mismo_que_repite_b27() -> None:
    assert _huella(RLS_JS.read_text(encoding="utf-8")) == HUELLA_JS_REPETIDO, (
        "tests/rls.test.mjs cambió: revise backend/tests/integracion/test_rls_por_el_backend.py (casos nuevos o "
        "distintos y TOTAL_JS, que debe sumar lo que imprime «OK: N verificaciones de permisos») y luego actualice "
        "HUELLA_JS_REPETIDO en este archivo."
    )


def test_las_secciones_suman_172() -> None:
    assert sum(TOTAL_JS.values()) == 172
    assert sorted(TOTAL_JS) == list(range(1, 8))


def test_la_huella_detecta_un_cambio_minimo() -> None:
    original = RLS_JS.read_text(encoding="utf-8")
    assert _huella(original + "\n") != HUELLA_JS_REPETIDO
    assert _huella(original.replace("\n", "\r\n")) == _huella(original)
