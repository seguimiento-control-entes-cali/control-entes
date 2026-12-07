"""B-32 y B-33: las formas de la API son las que espera la 3.0, comparadas con el TypeScript del repositorio.

Interfaces leídas: ``PerfilActividad`` y ``Notificacion`` (``frontend/src/dominio/actividad.ts``), ``InformeGenerado``,
``ResultadoCargaExcel`` y las firmas de ``RepositorioActividad``, ``RepositorioCruces`` y ``RepositorioHistorico``
(``frontend/src/datos/contratos/index.ts``), ``TemaManual`` y ``RevisionCruce`` (``frontend/src/dominio/cruces.ts``),
``RadicadoHistorico`` (``frontend/src/dominio/historico.ts``) y ``FilaHistorico``
(``frontend/src/dominio/excel-control/lectura.ts``). Se comparan con los esquemas de ``backend/openapi.json``. Si
alguien cambia el contrato de la 3.0 o un modelo del backend, esta prueba falla hasta revisarlos juntos.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest

from control_entes.herramientas.openapi import RUTA_OPENAPI
from tests.conftest import RAIZ_REPOSITORIO
from tests.contrato.test_contratos_catalogos_directorio import campos_de_interfaz

FRONT = RAIZ_REPOSITORIO / "frontend" / "src"
CONTRATOS = FRONT / "datos" / "contratos" / "index.ts"
ACTIVIDAD = FRONT / "dominio" / "actividad.ts"
CRUCES = FRONT / "dominio" / "cruces.ts"
HISTORICO = FRONT / "dominio" / "historico.ts"
LECTURA = FRONT / "dominio" / "excel-control" / "lectura.ts"


def _esquemas() -> dict[str, Any]:
    esquemas: dict[str, Any] = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))["components"]["schemas"]
    return esquemas


def _texto(archivo: Path) -> str:
    return archivo.read_text(encoding="utf-8")


RESPUESTAS = [
    (ACTIVIDAD, "PerfilActividad", "PerfilActividadRespuesta"),
    (ACTIVIDAD, "Notificacion", "NotificacionRespuesta"),
    (CONTRATOS, "InformeGenerado", "InformeRespuesta"),
    (CRUCES, "TemaManual", "TemaManualRespuesta"),
    (CRUCES, "RevisionCruce", "RevisionCruceRespuesta"),
    (HISTORICO, "RadicadoHistorico", "RadicadoRespuesta"),
]


@pytest.mark.parametrize(("archivo", "interfaz", "esquema"), RESPUESTAS, ids=[r[1] for r in RESPUESTAS])
def test_las_respuestas_tienen_los_campos_del_contrato(archivo: Path, interfaz: str, esquema: str) -> None:
    contrato = campos_de_interfaz(_texto(archivo), interfaz)
    modelo = _esquemas()[esquema]
    assert set(modelo["properties"]) == set(contrato)
    assert {c for c, o in contrato.items() if o} <= set(modelo.get("required", []))


def test_la_entrada_de_cada_fila_del_excel_es_filahistorico_cerrada() -> None:
    contrato = campos_de_interfaz(_texto(LECTURA), "FilaHistorico")
    modelo = _esquemas()["FilaHistoricoEntrada"]
    assert set(modelo["properties"]) == set(contrato)
    assert set(modelo["required"]) == set(contrato)  # en el contrato ninguno es opcional
    assert modelo["additionalProperties"] is False


def test_la_entrada_de_notificacion_es_notificacion_sin_ts_ni_usuario() -> None:
    """``registrarNotificacion(n: Omit<Notificacion, 'ts' | 'usuario'>)`` (``contratos/index.ts:211``)."""
    assert "registrarNotificacion(n: Omit<Notificacion, 'ts' | 'usuario'>)" in _texto(CONTRATOS)
    contrato = campos_de_interfaz(_texto(ACTIVIDAD), "Notificacion")
    for quitado in ("ts", "usuario"):
        contrato.pop(quitado)
    modelo = _esquemas()["NotificacionEntrada"]
    assert set(modelo["properties"]) == set(contrato)
    assert set(modelo["required"]) == {c for c, o in contrato.items() if o}
    assert modelo["additionalProperties"] is False


def _campos_en_linea(firma: str) -> dict[str, bool]:
    """Campos de un tipo escrito en la firma de un método: ``metodo(x: { a: string; b?: number })``."""
    encontrada = re.search(re.escape(firma) + r"\{(.*?)\}\)", _texto(CONTRATOS), re.DOTALL)
    assert encontrada, f"no se encontró {firma}"
    return {m.group(1): m.group(2) != "?" for m in re.finditer(r"(\w+)(\??):", encontrada.group(1))}


@pytest.mark.parametrize(
    ("firma", "esquema"),
    [("registrarInforme(e: ", "InformeEntrada"), ("cargarVigencias(c: ", "CargaEntrada")],
)
def test_entradas_escritas_en_la_firma_del_contrato(firma: str, esquema: str) -> None:
    contrato = _campos_en_linea(firma)
    modelo = _esquemas()[esquema]
    assert set(modelo["properties"]) == set(contrato)
    assert set(modelo["required"]) == {c for c, o in contrato.items() if o}
    assert modelo["additionalProperties"] is False


def test_el_resultado_de_la_carga_es_el_del_contrato_mas_el_conteo_de_la_base() -> None:
    """``ResultadoCargaExcel`` (``contratos/index.ts:173-180``) sin ``demo`` (solo la demostración) y con ``antes`` y
    ``despues``, que devuelve ``cargar_historico`` (``16_carga_excel.sql:117-120``)."""
    contrato = campos_de_interfaz(_texto(CONTRATOS), "ResultadoCargaExcel")
    contrato.pop("demo")
    modelo = _esquemas()["ResultadoCargaRespuesta"]
    assert set(modelo["properties"]) == set(contrato) | {"antes", "despues"}
    assert set(contrato) <= set(modelo["required"])


def test_las_firmas_de_cruces_son_las_que_usa_el_cuerpo() -> None:
    """La llave y la clave van en el cuerpo (no en la ruta): mismos nombres que la firma de la 3.0."""
    texto = _texto(CONTRATOS)
    assert "guardarTema(llave: string, tema: string): Promise<void>;" in texto
    assert (
        "guardarRevision(clave: string, estado: '' | RevisionCruce['estado'], nota?: string): Promise<void>;" in texto
    )
    esquemas = _esquemas()
    assert set(esquemas["TemaEntrada"]["properties"]) == {"llave", "tema"}
    assert set(esquemas["TemaEntrada"]["required"]) == {"llave", "tema"}
    assert set(esquemas["RevisionEntrada"]["properties"]) == {"clave", "estado", "nota"}
    assert set(esquemas["RevisionEntrada"]["required"]) == {"clave", "estado"}  # nota?: string


def test_lecturas_por_llave_y_ultimos_accesos_son_objetos() -> None:
    """``Record<string, ...>`` en la 3.0 (``contratos/index.ts:205``, ``:225``, ``:227``)."""
    rutas = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))["paths"]

    def esquema_200(ruta: str) -> dict[str, Any]:
        contenido: dict[str, Any] = rutas[ruta]["get"]["responses"]["200"]["content"]["application/json"]["schema"]
        return contenido

    assert esquema_200("/api/v1/actividad/accesos")["additionalProperties"] == {"type": "string"}
    assert esquema_200("/api/v1/cruces/temas")["additionalProperties"]["$ref"].endswith("/TemaManualRespuesta")
    assert esquema_200("/api/v1/cruces/revisiones")["additionalProperties"]["$ref"].endswith("/RevisionCruceRespuesta")
