"""B-35: las formas de la API de requerimientos son las que espera la 3.0, comparadas con el TypeScript del repositorio.

Fuentes leídas por la prueba (si cambian, la prueba falla hasta revisarlas junto con el backend):
- ``frontend/src/dominio/requerimientos.ts``: ``interface Requerimiento`` (respuesta de ``lista``).
- ``frontend/src/datos/contratos/index.ts``: ``crear(r: {...})`` (entrada), ``cerrar(...)`` → ``{ hash: string }``,
  ``escalar(id, canal)`` y ``urlSoporte(path)``.
- Canales del check de ``alertas_log.canal`` (``supabase/01_schema.sql:143``) y estados de ``requerimientos.estado``
  (``supabase/01_schema.sql:98``).
"""

from __future__ import annotations

import json
import re
from typing import Any

from control_entes.core.datos_y_archivo import TIPO_DATOS_Y_ARCHIVO
from control_entes.herramientas.openapi import RUTA_OPENAPI
from tests.conftest import RAIZ_REPOSITORIO
from tests.contrato.test_contratos_catalogos_directorio import campos_de_interfaz

CONTRATOS = RAIZ_REPOSITORIO / "frontend" / "src" / "datos" / "contratos" / "index.ts"
DOMINIO = RAIZ_REPOSITORIO / "frontend" / "src" / "dominio" / "requerimientos.ts"
ESQUEMA_01 = RAIZ_REPOSITORIO / "supabase" / "01_schema.sql"


def _contrato() -> dict[str, Any]:
    datos: dict[str, Any] = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))
    return datos


def _campos_de_crear() -> set[str]:
    """Campos del objeto que recibe ``crear(r: { ... })`` en ``contratos/index.ts``."""
    texto = CONTRATOS.read_text(encoding="utf-8")
    encontrado = re.search(r"\n\s*crear\(r: \{(.*?)\}\): Promise<void>;", texto, re.DOTALL)
    assert encontrado, "no se encontró crear(r: {...}) en el contrato de la 3.0"
    campos = set(re.findall(r"^\s*(\w+):", encontrado.group(1), re.MULTILINE))
    assert campos
    return campos


def test_la_respuesta_de_lista_es_el_requerimiento_de_la_3_0() -> None:
    contrato = campos_de_interfaz(DOMINIO.read_text(encoding="utf-8"), "Requerimiento")
    modelo = _contrato()["components"]["schemas"]["RequerimientoRespuesta"]
    assert set(modelo["properties"]) == set(contrato)
    obligatorios = {c for c, o in contrato.items() if o}
    assert obligatorios <= set(modelo.get("required", []))


def test_estado_solo_abierto_o_cerrado_como_la_3_0_y_la_base() -> None:
    assert "estado: 'abierto' | 'cerrado';" in DOMINIO.read_text(encoding="utf-8")
    assert "check (estado in ('abierto','cerrado'))" in ESQUEMA_01.read_text(encoding="utf-8")
    estado = _contrato()["components"]["schemas"]["RequerimientoRespuesta"]["properties"]["estado"]
    assert set(estado["enum"]) == {"abierto", "cerrado"}


def test_la_entrada_de_crear_es_el_contrato_y_esta_cerrada() -> None:
    modelo = _contrato()["components"]["schemas"]["NuevoRequerimientoEntrada"]
    assert set(modelo["properties"]) == _campos_de_crear()
    assert set(modelo["required"]) == _campos_de_crear()  # en la 3.0 ninguno es opcional
    assert modelo["additionalProperties"] is False


def test_escalar_acepta_solo_los_canales_de_la_base() -> None:
    check = re.search(r"canal\s+text[^\n]*check \(canal in \(([^)]*)\)\)", ESQUEMA_01.read_text(encoding="utf-8"))
    assert check, "no se encontró el check de alertas_log.canal en 01_schema.sql"
    canales_bd = set(re.findall(r"'(\w+)'", check.group(1)))
    modelo = _contrato()["components"]["schemas"]["EscalamientoEntrada"]
    assert set(modelo["properties"]["canal"]["enum"]) == canales_bd
    assert modelo["additionalProperties"] is False
    respuestas = _contrato()["paths"]["/api/v1/requerimientos/{requerimiento_id}/escalamientos"]["post"]["responses"]
    assert "204" in respuestas  # escalar(...): Promise<void>


def test_cierre_recibe_pdf_y_devuelve_hash() -> None:
    operacion = _contrato()["paths"]["/api/v1/requerimientos/{requerimiento_id}/cierre"]["post"]
    assert set(operacion["requestBody"]["content"]) == {TIPO_DATOS_Y_ARCHIVO}
    datos = operacion["requestBody"]["content"][TIPO_DATOS_Y_ARCHIVO]["schema"]["x-datos"]
    assert set(datos["properties"]) == {"orfeo", "fecha", "tipo_archivo"}
    assert {(p["name"], p["in"]) for p in operacion["parameters"]} == {("requerimiento_id", "path")}
    assert "Promise<{ hash: string }>" in CONTRATOS.read_text(encoding="utf-8")
    assert set(_contrato()["components"]["schemas"]["CierreRespuesta"]["properties"]) == {"hash"}


def test_enlace_del_soporte_recibe_path_y_devuelve_url() -> None:
    operacion = _contrato()["paths"]["/api/v1/requerimientos/soportes/enlace"]["post"]
    assert "parameters" not in operacion
    assert set(_contrato()["components"]["schemas"]["SoportePedido"]["properties"]) == {"path"}
    assert "urlSoporte(path: string): Promise<string>;" in CONTRATOS.read_text(encoding="utf-8")
    assert set(_contrato()["components"]["schemas"]["EnlaceSoporte"]["properties"]) == {"url"}


def test_crear_devuelve_id_texto() -> None:
    creado = _contrato()["components"]["schemas"]["RequerimientoCreado"]
    assert creado["properties"]["id"]["type"] == "string"  # uuid de requerimientos.id
