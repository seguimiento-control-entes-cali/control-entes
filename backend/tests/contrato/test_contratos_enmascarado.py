"""B-38: el enmascarado no cambia la FORMA de la API (``backend/openapi.json``) que espera la 3.0.

El celular oculto («********2233») y el asunto oculto siguen siendo texto: los campos deben seguir declarados como
``string`` en las respuestas (``telefono`` de ``ResponsableDirectorio`` y ``DependenciaRespuesta``, ``tel`` de
``NotificacionRespuesta``, ``asunto`` de ``RequerimientoRespuesta`` y ``asu`` de ``RadicadoRespuesta``, que admite
nulo). Si alguien cambiara el tipo (p. ej. un objeto con «oculto: true»), la 3.0 dejaría de entenderlo.
"""

from __future__ import annotations

import json
import re
from typing import Any

import pytest

from control_entes.herramientas.openapi import RUTA_OPENAPI

ESQUEMAS: dict[str, Any] = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))["components"]["schemas"]


@pytest.mark.parametrize(
    ("esquema", "campo"),
    [
        ("ResponsableDirectorio", "telefono"),
        ("DependenciaRespuesta", "telefono"),
        ("NotificacionRespuesta", "tel"),
        ("RequerimientoRespuesta", "asunto"),
    ],
)
def test_los_campos_enmascarados_siguen_siendo_texto_obligatorio(esquema: str, campo: str) -> None:
    propiedades = ESQUEMAS[esquema]["properties"]
    assert propiedades[campo]["type"] == "string"
    assert campo in ESQUEMAS[esquema]["required"]


def test_el_asunto_del_historico_sigue_siendo_texto_o_nulo() -> None:
    tipos = {x.get("type") for x in ESQUEMAS["RadicadoRespuesta"]["properties"]["asu"]["anyOf"]}
    assert tipos == {"string", "null"}


# --- Validador de B-38 (8-dic-2026): ninguna RESPUESTA nueva puede llevar un celular sin pasar por la regla C0 --------

_PARECE_CELULAR = re.compile(r"tel|celular|phone|whats|movil|móvil", re.IGNORECASE)

# Las únicas respuestas con un celular, y todas pasan por ``shared/enmascarado.celular_para_rol`` (lo prueba
# ``tests/unit/test_enmascarado.py::test_las_tres_rutas_con_celular_aplican_la_decision_c0``).
CAMPOS_CELULAR_ENMASCARADOS: frozenset[tuple[str, str]] = frozenset(
    {("ResponsableDirectorio", "telefono"), ("DependenciaRespuesta", "telefono"), ("NotificacionRespuesta", "tel")}
)


def _esquemas_de_respuestas(openapi: dict[str, Any]) -> set[str]:
    """Nombres de los esquemas que aparecen (directa o anidadamente) en alguna respuesta de la API."""
    pendientes = [
        m.group(1)
        for operaciones in openapi["paths"].values()
        for operacion in operaciones.values()
        for m in re.finditer(r"#/components/schemas/(\w+)", json.dumps(operacion.get("responses", {})))
    ]
    vistos: set[str] = set()
    while pendientes:
        nombre = pendientes.pop()
        if nombre in vistos:
            continue
        vistos.add(nombre)
        pendientes.extend(re.findall(r"#/components/schemas/(\w+)", json.dumps(ESQUEMAS[nombre])))
    return vistos


def test_ninguna_respuesta_lleva_un_celular_fuera_de_las_tres_enmascaradas() -> None:
    """Si un módulo nuevo (planes, cuentas, sistema…) agrega un campo de celular a una respuesta, esta prueba falla
    hasta que esa ruta aplique la decisión C0 y se agregue aquí (con su prueba por rol)."""
    openapi = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))
    encontrados = {
        (nombre, campo)
        for nombre in _esquemas_de_respuestas(openapi)
        for campo in ESQUEMAS[nombre].get("properties", {})
        if _PARECE_CELULAR.search(campo)
    }
    assert encontrados == CAMPOS_CELULAR_ENMASCARADOS
