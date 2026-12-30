"""O2 (DISENO_BACKEND §22): TODA ruta que recibe cuerpo tiene un tope de bytes CONOCIDO y revisado.

* Si se agrega una ruta con cuerpo y no se anota aquí (con el tope por defecto o el suyo), la prueba falla: obliga a
  decidir el tope de la ruta nueva.
* El tope que aplica el middleware (``app.state.topes_cuerpo``) es el que se espera para cada ruta.
* Las rutas JSON con el tope por defecto caben en él: el mayor cuerpo que admiten sus esquemas (texto solo ASCII)
  es menor que el tope. Si alguien sube el largo máximo de un campo y el cuerpo deja de caber, la prueba lo dice.
"""

from __future__ import annotations

import math
import re
from typing import Any, Final

import pytest

from control_entes.core.config import TOPE_CUERPO_POR_DEFECTO
from control_entes.core.datos_y_archivo import TOPE_LINEA_DE_DATOS
from control_entes.core.tope_cuerpo import LLAVE_BYTES
from control_entes.main import crear_app
from control_entes.modules.catalogos.dominio.modelos import TAMANO_MAXIMO_PLANTILLA
from control_entes.modules.historico.api.rutas import TOPE_BYTES_CARGA
from control_entes.modules.planes.dominio.avances_documentos import TAMANO_MAXIMO_DOCUMENTO, TAMANO_MAXIMO_SOPORTE
from control_entes.modules.planes.dominio.parte4 import TOPE_BYTES_IMPORTACION
from control_entes.modules.requerimientos.dominio.modelos import TAMANO_MAXIMO_SOPORTE as PDF_REQUERIMIENTO
from tests.conftest import config_de_prueba

D: Final = "defecto"

# (método, ruta) → tope. Inventario del 8-dic-2026 (39 rutas con cuerpo en openapi.json).
TOPES_ESPERADOS: Final[dict[tuple[str, str], int | str]] = {
    ("POST", "/api/v1/actividad/informes"): D,
    ("POST", "/api/v1/actividad/notificaciones"): D,
    ("POST", "/api/v1/catalogos/dependencias"): D,
    ("PUT", "/api/v1/catalogos/dependencias/{dependencia_id}"): D,
    ("PUT", "/api/v1/catalogos/dependencias/{dependencia_id}/plantilla"): TAMANO_MAXIMO_PLANTILLA,
    ("POST", "/api/v1/catalogos/entes"): D,
    ("PUT", "/api/v1/catalogos/entes/{ente_id}"): D,
    ("PUT", "/api/v1/cruces/revisiones"): D,
    ("PUT", "/api/v1/cruces/temas"): D,
    ("POST", "/api/v1/cuentas/acciones"): D,
    ("PATCH", "/api/v1/cuentas/{cuenta_id}"): D,
    ("PUT", "/api/v1/directorio/responsables"): D,
    ("POST", "/api/v1/historico/cargas"): TOPE_BYTES_CARGA,
    ("POST", "/api/v1/planes/acciones"): D,
    ("PUT", "/api/v1/planes/acciones/{accion_id}"): D,
    ("POST", "/api/v1/planes/acciones/{accion_id}/avances"): TAMANO_MAXIMO_SOPORTE + TOPE_LINEA_DE_DATOS,
    ("POST", "/api/v1/planes/{plan_id}/plan-firmado"): TAMANO_MAXIMO_SOPORTE + TOPE_LINEA_DE_DATOS,  # script 51
    ("POST", "/api/v1/planes/avances/{avance_id}/revision"): D,
    ("POST", "/api/v1/planes/documentos"): TAMANO_MAXIMO_DOCUMENTO + TOPE_LINEA_DE_DATOS,
    ("PATCH", "/api/v1/planes/documentos/{documento_id}"): D,
    ("POST", "/api/v1/planes/hallazgos"): D,
    ("PUT", "/api/v1/planes/hallazgos/{hallazgo_id}"): D,
    ("POST", "/api/v1/planes/hallazgos/{hallazgo_id}/revision"): D,
    ("POST", "/api/v1/planes/importaciones"): TOPE_BYTES_IMPORTACION,
    ("POST", "/api/v1/planes/archivos/contenido"): D,  # AD-34: la ruta del archivo va en el cuerpo
    ("POST", "/api/v1/planes/informes"): D,
    ("POST", "/api/v1/planes/informes/buscar"): D,  # AD-34
    ("PUT", "/api/v1/planes/informes/{informe_id}"): D,
    ("POST", "/api/v1/planes"): D,
    ("PUT", "/api/v1/planes/{plan_id}"): D,
    ("POST", "/api/v1/planes/{plan_id}/eliminacion"): D,  # script 60: el motivo
    ("POST", "/api/v1/planes/hallazgos/{hallazgo_id}/eliminacion"): D,
    ("POST", "/api/v1/planes/acciones/{accion_id}/eliminacion"): D,
    ("POST", "/api/v1/planes/prorrogas"): D,
    ("PUT", "/api/v1/planes/prorrogas/{prorroga_id}"): D,
    ("POST", "/api/v1/planes/prorrogas/{prorroga_id}/resolucion"): D,
    ("POST", "/api/v1/planes/traslados"): D,
    ("PUT", "/api/v1/planes/traslados/{traslado_id}"): D,
    ("POST", "/api/v1/planes/{plan_id}/sia"): D,
    ("POST", "/api/v1/requerimientos"): D,
    ("POST", "/api/v1/requerimientos/soportes/enlace"): D,  # AD-34
    ("POST", "/api/v1/requerimientos/{requerimiento_id}/cierre"): PDF_REQUERIMIENTO + TOPE_LINEA_DE_DATOS,
    ("POST", "/api/v1/requerimientos/{requerimiento_id}/escalamientos"): D,
    ("POST", "/api/v1/requerimientos/{requerimiento_id}/correccion"): D,
    ("POST", "/api/v1/requerimientos/{requerimiento_id}/reapertura"): D,
    ("POST", "/api/v1/requerimientos/cierre-orfeo/revision"): D,
    ("POST", "/api/v1/requerimientos/cierre-orfeo"): D,
    ("POST", "/api/v1/requerimientos/orfeo/solicitudes"): D,
    ("PATCH", "/api/v1/sistema/configuracion"): D,
    ("POST", "/api/v1/sistema/errores"): D,
    ("PATCH", "/api/v1/sistema/eventos/{evento_id}"): D,
}

# Campos sin tope de largo en el esquema: el tope de bytes por defecto es su ÚNICO límite antes de leer el cuerpo.
# ``detalle`` de errores se revisa además DESPUÉS (8 KB, sistema/api/rutas.py); ``causa_detalle`` no (DISENO §22.5).
SIN_TOPE_EN_EL_ESQUEMA: Final = {
    ("PUT", "/api/v1/planes/hallazgos/{hallazgo_id}"),
    ("POST", "/api/v1/sistema/errores"),
}


def _openapi() -> dict[str, Any]:
    return crear_app(config_de_prueba()).openapi()


def _con_cuerpo(doc: dict[str, Any]) -> dict[tuple[str, str], dict[str, Any]]:
    return {
        (metodo.upper(), ruta): op
        for ruta, ops in doc["paths"].items()
        for metodo, op in ops.items()
        if isinstance(op, dict) and "requestBody" in op
    }


def test_toda_ruta_con_cuerpo_tiene_un_tope_conocido() -> None:
    rutas = set(_con_cuerpo(_openapi()))
    assert rutas - set(TOPES_ESPERADOS) == set(), "Ruta con cuerpo SIN tope revisado: anótela en TOPES_ESPERADOS"
    assert set(TOPES_ESPERADOS) - rutas == set(), "Ruta anotada que ya no recibe cuerpo: quítela de TOPES_ESPERADOS"


def test_el_contrato_publica_el_tope_propio_de_cada_ruta() -> None:
    for clave, op in _con_cuerpo(_openapi()).items():
        esperado = TOPES_ESPERADOS[clave]
        if esperado == D:
            assert LLAVE_BYTES not in op, clave
        else:
            assert op[LLAVE_BYTES] == esperado, clave


@pytest.mark.parametrize(("metodo", "plantilla"), sorted(TOPES_ESPERADOS))
def test_el_middleware_aplica_el_tope_esperado(metodo: str, plantilla: str) -> None:
    app = crear_app(config_de_prueba())
    ruta = re.sub(r"\{[^}]+\}", "00000000-0000-4000-8000-000000000001", plantilla)
    esperado = TOPES_ESPERADOS[(metodo, plantilla)]
    tope, _ = app.state.topes_cuerpo.para(metodo, ruta)
    assert tope == (TOPE_CUERPO_POR_DEFECTO if esperado == D else esperado)


def _maximo(esquema: dict[str, Any], componentes: dict[str, Any]) -> float:
    """Bytes del mayor JSON (solo ASCII) que admite el esquema; ``inf`` si algún campo no tiene tope."""
    if "$ref" in esquema:
        return _maximo(componentes[esquema["$ref"].rsplit("/", 1)[-1]], componentes)
    for combinado in ("anyOf", "oneOf", "allOf"):
        if combinado in esquema:
            return max(_maximo(x, componentes) for x in esquema[combinado])
    tipo = esquema.get("type")
    if tipo == "string":
        if "maxLength" in esquema:
            return int(esquema["maxLength"]) + 2
        return 80 if ("pattern" in esquema or "format" in esquema or "enum" in esquema) else math.inf
    if "enum" in esquema or "const" in esquema:
        return 80
    if tipo in ("number", "integer"):
        return 25
    if tipo in ("boolean", "null"):
        return 5
    if tipo == "array":
        if "maxItems" not in esquema:
            return math.inf
        return 2 + int(esquema["maxItems"]) * (_maximo(esquema.get("items", {}), componentes) + 1)
    if tipo == "object" or "properties" in esquema:
        if esquema.get("additionalProperties") not in (None, False):
            return math.inf
        return 2 + sum(len(k) + 4 + _maximo(v, componentes) for k, v in esquema.get("properties", {}).items())
    return math.inf


def test_los_cuerpos_json_con_el_tope_por_defecto_caben_en_el() -> None:
    doc = _openapi()
    componentes = doc["components"]["schemas"]
    for clave, op in _con_cuerpo(doc).items():
        contenido = op["requestBody"].get("content", {})
        if TOPES_ESPERADOS[clave] != D or "application/json" not in contenido:
            continue
        maximo = _maximo(contenido["application/json"]["schema"], componentes)
        if clave in SIN_TOPE_EN_EL_ESQUEMA:
            assert maximo == math.inf, f"{clave} ya tiene tope en el esquema: quítela de SIN_TOPE_EN_EL_ESQUEMA"
            continue
        assert maximo < TOPE_CUERPO_POR_DEFECTO, f"{clave}: {maximo} bytes no caben en el tope por defecto"


def test_el_mayor_cuerpo_json_normal_es_el_que_dice_el_diseno() -> None:
    """DISENO_BACKEND §22.2 y core/config.py citan 603 308 bytes (PUT /planes/{plan_id}): si cambia, actualizar."""
    doc = _openapi()
    componentes = doc["components"]["schemas"]
    maximos = {
        clave: _maximo(op["requestBody"]["content"]["application/json"]["schema"], componentes)
        for clave, op in _con_cuerpo(doc).items()
        if TOPES_ESPERADOS[clave] == D
        and "application/json" in op["requestBody"].get("content", {})
        and clave not in SIN_TOPE_EN_EL_ESQUEMA
    }
    mayor = max(maximos, key=lambda c: maximos[c])
    # script 60: +1019 bytes = "cierre_motivo": con 1000 caracteres (antes 602 289)
    assert (mayor, maximos[mayor]) == (("PUT", "/api/v1/planes/{plan_id}"), 603_308)
