"""B-30 y B-31: las formas de la API son las que espera la 3.0, comparadas con el TypeScript del repositorio.

Lee las interfaces de ``frontend/src/datos/contratos/index.ts`` (``Ente``, ``Dependencia``, ``Configuracion``) y de
``frontend/src/dominio/directorio.ts`` (``Organismo``, ``Responsable``) y las compara con los esquemas de
``backend/openapi.json``: mismos nombres de campo; los obligatorios del contrato lo son también en la respuesta; en la
ENTRADA, los opcionales del contrato (``titularNombre?``...) no son obligatorios y nunca se acepta el ``id`` en el
cuerpo. Si alguien cambia el contrato de la 3.0 o un modelo del backend, esta prueba falla hasta revisarlos juntos.
"""

from __future__ import annotations

import json
import re
from typing import Any

import pytest

from control_entes.herramientas.openapi import RUTA_OPENAPI
from tests.conftest import RAIZ_REPOSITORIO

CONTRATOS = RAIZ_REPOSITORIO / "frontend" / "src" / "datos" / "contratos" / "index.ts"
DIRECTORIO = RAIZ_REPOSITORIO / "frontend" / "src" / "dominio" / "directorio.ts"


def campos_de_interfaz(texto: str, nombre: str) -> dict[str, bool]:
    """``{campo: obligatorio}`` de ``export interface <nombre> { ... }`` (sin comentarios)."""
    encontrada = re.search(rf"export interface {nombre} \{{(.*?)\n\}}", texto, re.DOTALL)
    assert encontrada, f"no se encontró la interfaz {nombre}"
    cuerpo = re.sub(r"/\*.*?\*/", "", encontrada.group(1), flags=re.DOTALL)
    campos: dict[str, bool] = {}
    for linea in cuerpo.splitlines():
        campo = re.match(r"\s*(\w+)(\??):", linea)
        if campo:
            campos[campo.group(1)] = campo.group(2) != "?"
    assert campos, f"la interfaz {nombre} no tiene campos legibles"
    return campos


def _esquemas() -> dict[str, Any]:
    esquemas: dict[str, Any] = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))["components"]["schemas"]
    return esquemas


RESPUESTAS = [
    (CONTRATOS, "Ente", "EnteRespuesta"),
    (CONTRATOS, "Dependencia", "DependenciaRespuesta"),
    (CONTRATOS, "Configuracion", "ConfiguracionRespuesta"),
    (DIRECTORIO, "Organismo", "OrganismoRespuesta"),
    (DIRECTORIO, "Responsable", "ResponsableDirectorio"),
]
ENTRADAS = [
    (CONTRATOS, "Ente", "EnteEntrada"),
    (CONTRATOS, "Dependencia", "DependenciaEntrada"),
    (DIRECTORIO, "Responsable", "ResponsableDirectorio"),
]


@pytest.mark.parametrize(("archivo", "interfaz", "esquema"), RESPUESTAS, ids=lambda x: str(x).rsplit("\\", 1)[-1])
def test_las_respuestas_tienen_los_campos_del_contrato(archivo: Any, interfaz: str, esquema: str) -> None:
    contrato = campos_de_interfaz(archivo.read_text(encoding="utf-8"), interfaz)
    modelo = _esquemas()[esquema]
    assert set(modelo["properties"]) == set(contrato)
    obligatorios = {c for c, o in contrato.items() if o}
    assert obligatorios <= set(modelo.get("required", []))


@pytest.mark.parametrize(("archivo", "interfaz", "esquema"), ENTRADAS, ids=lambda x: str(x).rsplit("\\", 1)[-1])
def test_las_entradas_son_el_contrato_sin_id_y_cerradas(archivo: Any, interfaz: str, esquema: str) -> None:
    contrato = campos_de_interfaz(archivo.read_text(encoding="utf-8"), interfaz)
    contrato.pop("id", None)  # Omit<X, 'id'>: el id va en la ruta
    modelo = _esquemas()[esquema]
    assert set(modelo["properties"]) == set(contrato)
    assert set(modelo.get("required", [])) == {c for c, o in contrato.items() if o}
    assert modelo.get("additionalProperties") is False  # campos desconocidos → 422


def test_tipos_basicos_iguales_al_contrato() -> None:
    """Números, textos y booleanos de ``Ente`` y ``Dependencia`` (``contratos/index.ts:104-123``)."""
    esquemas = _esquemas()
    assert esquemas["EnteRespuesta"]["properties"]["id"]["type"] == "integer"
    assert esquemas["EnteRespuesta"]["properties"]["activo"]["type"] == "boolean"
    assert esquemas["DependenciaRespuesta"]["properties"]["secretarioNombre"]["type"] == "string"
    assert esquemas["ConfiguracionRespuesta"]["properties"]["diasRojo"]["type"] == "integer"


def test_la_lectura_del_typescript_detecta_opcionales() -> None:
    texto = "export interface X {\n  a: number;\n  /** comentario: b */\n  b?: string;\n}\n"
    assert campos_de_interfaz(texto, "X") == {"a": True, "b": False}
