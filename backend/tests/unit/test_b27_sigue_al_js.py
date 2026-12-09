"""Guarda de B-27 (validación del PR #100, 6-dic-2026): ``tests/integracion/test_rls_por_el_backend.py`` repite, una
por una, las verificaciones de ``tests/rls.test.mjs`` y compara cada sección con ``TOTAL_JS`` (172 al escribirse, 173
desde los scripts 39 y 40). Esa cifra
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

# Huella del rls.test.mjs de origin/main a9731a9 (el que repite B-27), con saltos de línea normalizados a «\n» (así
# da igual si git lo sacó con CRLF en Windows). Historia: 8390815… = main b0b2d92 (B-27 original, 172 verificaciones);
# ab365371… = main a9731a9, tras el PR #94 (commit 2a4d7a6, scripts 39 y 40): la sección 3 exige el PDF para cerrar
# (+1 verificación), la sección 4 crea plan y hallazgos como Control Interno y la 5 pide la dependencia y la fecha, sin
# correo, en el aviso de «ya fue cargado». test_rls_por_el_backend.py se revisó caso por caso contra ese diff
# (7-dic-2026). 5c5def00… = rama del script 47 (PR #114): la sección 3 deja el PDF «subido» por el secretario de A
# (storage.objects con owner) y lo cierra con la ruta 2026/soporte_1765000000000.pdf; mismo número de verificaciones
# (173). test_rls_por_el_backend.py:299-317 hace lo mismo (revisado por el validador del 47, 7-dic-2026).
# 94632b5f… = rama del script 50 (PR #158): el paso 8 de la sección 4 sube antes el archivo al depósito «archivo» con owner = secretario de A
# (el 50 exige que el documento sea un objeto propio); mismo número de verificaciones (173). test_rls_por_el_backend.py
# hace lo mismo (flujo partido en pasos[:8] y pasos[8:], con la subida en medio).
HUELLA_JS_REPETIDO = "94632b5ff06690bc1121533e15b729c0d73efc990a660a08e07042a1af4c56b0"


def _huella(texto: str) -> str:
    return hashlib.sha256(texto.replace("\r\n", "\n").encode("utf-8")).hexdigest()


def test_el_js_es_el_mismo_que_repite_b27() -> None:
    assert _huella(RLS_JS.read_text(encoding="utf-8")) == HUELLA_JS_REPETIDO, (
        "tests/rls.test.mjs cambió: revise backend/tests/integracion/test_rls_por_el_backend.py (casos nuevos o "
        "distintos y TOTAL_JS, que debe sumar lo que imprime «OK: N verificaciones de permisos») y luego actualice "
        "HUELLA_JS_REPETIDO en este archivo."
    )


def test_las_secciones_suman_173() -> None:
    assert sum(TOTAL_JS.values()) == 173
    assert sorted(TOTAL_JS) == list(range(1, 8))


def test_la_huella_detecta_un_cambio_minimo() -> None:
    original = RLS_JS.read_text(encoding="utf-8")
    assert _huella(original + "\n") != HUELLA_JS_REPETIDO
    assert _huella(original.replace("\n", "\r\n")) == _huella(original)
