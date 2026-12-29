"""B-37: las formas de ``/api/v1/sistema`` y ``/api/v1/cuentas`` son las que espera la 3.0.

Lee las interfaces de ``frontend/src/dominio/configuracion.ts`` (``ConfiguracionGeneral``, ``ArchivoRespaldo``,
``EventoSistema``, ``CargaExcel``, ``VistaPreviaAvisos``) y ``frontend/src/dominio/cuentas.ts`` (``Cuenta`` y el tipo
``AccionCuenta``), y los tipos de retorno de ``RepositorioSistema`` y ``RepositorioCuentas``
(``frontend/src/datos/contratos/index.ts:264-303``), y los compara con ``backend/openapi.json``. Si alguien cambia el
contrato de la 3.0 o un modelo del backend, esta prueba falla hasta revisarlos juntos.
"""

from __future__ import annotations

import json
import re
from typing import Any, get_args

import pytest

from control_entes.herramientas.openapi import RUTA_OPENAPI
from control_entes.modules.cuentas.dominio.modelos import ACCIONES, AccionCuenta, RolCuenta
from tests.conftest import RAIZ_REPOSITORIO
from tests.contrato.test_contratos_catalogos_directorio import campos_de_interfaz

CONFIGURACION = RAIZ_REPOSITORIO / "frontend" / "src" / "dominio" / "configuracion.ts"
CUENTAS = RAIZ_REPOSITORIO / "frontend" / "src" / "dominio" / "cuentas.ts"
CONTRATOS = RAIZ_REPOSITORIO / "frontend" / "src" / "datos" / "contratos" / "index.ts"
ESQUEMA_SQL = RAIZ_REPOSITORIO / "supabase" / "01_schema.sql"


def _openapi() -> dict[str, Any]:
    datos: dict[str, Any] = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))
    return datos


def _esquemas() -> dict[str, Any]:
    esquemas: dict[str, Any] = _openapi()["components"]["schemas"]
    return esquemas


RESPUESTAS = [
    (CONFIGURACION, "ConfiguracionGeneral", "ConfiguracionGeneralRespuesta"),
    (CONFIGURACION, "ArchivoRespaldo", "ArchivoRespaldoRespuesta"),
    (CONFIGURACION, "EventoSistema", "EventoSistemaRespuesta"),
    (CONFIGURACION, "CargaExcel", "CargaRespuesta"),
    (CONFIGURACION, "VistaPreviaAvisos", "VistaPreviaRespuesta"),
    # Scripts 66 y 68 (a_dependencias y columna_68 opcionales: una función anterior al 68 no los trae)
    (CONFIGURACION, "VistaPreviaAvisosRequerimientos", "VistaPreviaRequerimientosRespuesta"),
    (CUENTAS, "Cuenta", "CuentaRespuesta"),
]


@pytest.mark.parametrize(("archivo", "interfaz", "esquema"), RESPUESTAS, ids=[r[1] for r in RESPUESTAS])
def test_las_respuestas_tienen_los_campos_del_contrato(archivo: Any, interfaz: str, esquema: str) -> None:
    contrato = campos_de_interfaz(archivo.read_text(encoding="utf-8"), interfaz)
    modelo = _esquemas()[esquema]
    assert set(modelo["properties"]) == set(contrato)
    obligatorios = {c for c, o in contrato.items() if o}
    assert obligatorios == set(modelo.get("required", []))


def test_dependencias_de_la_vista_previa() -> None:
    """``dependencias: { dependencia; previo; atraso; correo }[]`` (configuracion.ts:86)."""
    texto = CONFIGURACION.read_text(encoding="utf-8")
    linea = re.search(r"dependencias: \{(.*?)\}\[\];", texto)
    assert linea
    campos = set(re.findall(r"(\w+):", linea.group(1)))
    modelo = _esquemas()["DependenciaAvisoRespuesta"]
    assert set(modelo["properties"]) == campos == set(modelo["required"])


def test_retornos_de_los_metodos_del_contrato() -> None:
    """``{ enviados }``, ``{ registros; kb }``, ``{ mensaje }`` y ``{ clave; mensaje }`` (contratos :269-295)."""
    texto = CONTRATOS.read_text(encoding="utf-8")
    for metodo, esquema in [
        ("probarResumen", "ResumenRespuesta"),
        ("crearRespaldo", "RespaldoCreadoRespuesta"),
        ("gestionar", "MensajeRespuesta"),
        ("claveTemporal", "ClaveTemporalRespuesta"),
    ]:
        firma = re.search(rf"\b{metodo}\(.*?\): Promise<\{{(.*?)\}}>;", texto)
        assert firma, metodo
        campos = set(re.findall(r"(\w+):", firma.group(1)))
        modelo = _esquemas()[esquema]
        assert set(modelo["properties"]) == campos == set(modelo["required"]), metodo


def test_entrada_de_configuracion_es_lo_que_edita_la_3_0() -> None:
    """``Partial<ConfiguracionGeneral>``: solo campos de la interfaz, ninguno obligatorio, cerrada."""
    contrato = campos_de_interfaz(CONFIGURACION.read_text(encoding="utf-8"), "ConfiguracionGeneral")
    modelo = _esquemas()["CambiosConfiguracionEntrada"]
    assert set(modelo["properties"]) <= set(contrato)
    assert set(modelo["properties"]) == {
        "dias_rojo",
        "correo_disciplinario",
        "resumen_activo",
        "avisos_activo",
        "avisos_copia_correo",
        "firmante_planes_nombre",  # script 43 (FirmantePlanes, PantallaConfiguracion.tsx)
        "firmante_planes_cargo",
        "avisos_req_activo",  # script 66 (AvisoRequerimientos, PantallaConfiguracion.tsx)
        "avisos_req_copia_ci",
        "avisos_req_a_dependencias",  # script 68 (casilla «Enviar también a las dependencias»)
    }
    assert not modelo.get("required")
    assert modelo.get("additionalProperties") is False


def test_entrada_de_cuenta_es_pick_sin_id_y_cerrada() -> None:
    """``Pick<Cuenta, 'id' | 'rol' | 'dependencia_id' | 'activo'>`` (contratos :276); el id va en la ruta."""
    modelo = _esquemas()["CambioCuentaEntrada"]
    assert set(modelo["properties"]) == set(modelo["required"]) == {"rol", "dependencia_id", "activo"}
    assert modelo.get("additionalProperties") is False


def test_acciones_iguales_a_la_3_0() -> None:
    texto = CUENTAS.read_text(encoding="utf-8")
    bloque = re.search(r"export type AccionCuenta =(.*?);", texto, re.DOTALL)
    assert bloque
    de_la_3_0 = re.findall(r"'(\w+)'", bloque.group(1))
    assert list(ACCIONES) == de_la_3_0
    assert set(get_args(AccionCuenta)) == set(de_la_3_0)
    accion = _esquemas()["AccionEntrada"]
    assert accion.get("additionalProperties") is False
    assert accion["required"] == ["accion"]


def test_roles_de_cuenta_iguales_al_check_de_profiles() -> None:
    """``rol in ('admin', 'alcalde', 'secretario', 'enlace', 'control_interno')`` (01_schema.sql:49-50)."""
    texto = ESQUEMA_SQL.read_text(encoding="utf-8")
    check = re.search(r"rol\s+text[^,]*?check\s*\(\s*rol\s+in\s*\(([^)]*)\)", texto)
    assert check, "no se encontró el check de profiles.rol"
    assert set(re.findall(r"'(\w+)'", check.group(1))) == set(get_args(RolCuenta))


@pytest.mark.parametrize(
    ("ruta", "metodo"),
    [
        ("/api/v1/sistema/configuracion", "get"),
        ("/api/v1/sistema/configuracion", "patch"),
        ("/api/v1/sistema/errores", "post"),
        ("/api/v1/sistema/resumen/prueba", "post"),
        ("/api/v1/sistema/avisos/vista-previa", "get"),
        ("/api/v1/sistema/avisos-requerimientos/vista-previa", "get"),
        ("/api/v1/sistema/respaldos", "get"),
        ("/api/v1/sistema/respaldos", "post"),
        ("/api/v1/sistema/respaldos/{nombre}/enlace", "get"),
        ("/api/v1/sistema/eventos", "get"),
        ("/api/v1/sistema/eventos/{evento_id}", "patch"),
        ("/api/v1/sistema/cargas", "get"),
        ("/api/v1/cuentas", "get"),
        ("/api/v1/cuentas/acciones", "post"),
        ("/api/v1/cuentas/{cuenta_id}/clave-temporal", "post"),
        ("/api/v1/cuentas/{cuenta_id}", "patch"),
    ],
)
def test_cada_metodo_del_contrato_tiene_su_ruta(ruta: str, metodo: str) -> None:
    assert metodo in _openapi()["paths"][ruta]


def test_ninguna_ruta_expone_el_modo_cron() -> None:
    """El modo de pg_cron (cabecera ``x-cron-clave``) no se expone: ninguna ruta la declara ni la acepta."""
    texto = RUTA_OPENAPI.read_text(encoding="utf-8").lower()
    assert "x-cron-clave" not in texto
    assert "cron" not in json.dumps(_openapi()["paths"]).lower()
