"""B-38: el enmascarado no cambia la FORMA de la API (``backend/openapi.json``) que espera la 3.0.

El celular oculto («********2233») y el asunto oculto siguen siendo texto: los campos deben seguir declarados como
``string`` en las respuestas (``telefono`` de ``ResponsableDirectorio`` y ``DependenciaRespuesta``, ``tel`` de
``NotificacionRespuesta``, ``asunto`` de ``RequerimientoRespuesta`` y ``asu`` de ``RadicadoRespuesta``, que admite
nulo). Si alguien cambiara el tipo (p. ej. un objeto con «oculto: true»), la 3.0 dejaría de entenderlo.
"""

from __future__ import annotations

import json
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
