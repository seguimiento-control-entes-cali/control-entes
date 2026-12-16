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
# 94632b5f… = rama del script 50 (PR #158): el paso 8 de la sección 4 sube antes el archivo al depósito «archivo»
# con owner = secretario de A (el 50 exige que el documento sea un objeto propio); mismo número de verificaciones
# (173). test_rls_por_el_backend.py hace lo mismo (flujo partido en pasos[:8] y pasos[8:], con la subida en medio).
# 9298ed48… = rama fix/camino-directo-16dic (PR #189): solo agrega la sección 8; las secciones 1 a 7 (173) no cambian.
# La 8 NO se repite aquí a propósito: comprueba lo que supone el camino DIRECTO de la 3.0 (que PostgREST devuelva las filas
# tocadas, el borrado en storage.objects con la cuenta y un mensaje de la base que traduce el navegador). El backend ya lee
# «returning id» y lo prueba con PostgreSQL por sus propias rutas: test_catalogos_api.py (404 y 403 de entes y
# dependencias), test_sistema_cuentas_api.py (configuración, eventos y cuentas), test_planes_escrituras_api.py (404 en
# plan, hallazgo, acción y traslado ajenos o inexistentes) y test_planes_avances_api.py (papelera y borrado definitivo).
HUELLA_JS_REPETIDO = "9298ed48970dba491bec75f53bdcef6d612a17f4be70ceddb27184a53b0c8be3"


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
