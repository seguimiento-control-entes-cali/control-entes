"""B-11: ``backend/openapi.json`` está versionado y coincide con la aplicación (falla si se olvida regenerar)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import control_entes.herramientas.openapi as modulo
from control_entes.herramientas.openapi import RUTA_OPENAPI, a_texto, main, openapi_de_referencia
from tests.conftest import RAIZ_BACKEND


def test_el_archivo_versionado_coincide_con_la_aplicacion() -> None:
    assert RUTA_OPENAPI == RAIZ_BACKEND / "openapi.json"
    archivo = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))
    assert archivo == openapi_de_referencia(), (
        "openapi.json está desactualizado: ejecute  uv run python -m control_entes.herramientas.openapi"
    )


# Rutas publicadas y sus métodos. Una ruta nueva hace fallar esta prueba hasta que se agrega aquí A PROPÓSITO (y a la
# matriz endpoint × rol de B-26, ``tests/permisos/test_matriz_endpoint_rol.py``).
RUTAS_ESPERADAS: dict[str, set[str]] = {
    "/salud": {"get"},
    "/salud/lista": {"get"},  # AD-31
    "/api/v1/interruptor": {"get"},  # B-50 (P-22): pública, sin datos
    "/api/v1/identidad/yo": {"get"},
    "/api/v1/identidad/acceso": {"post"},
    "/api/v1/auditoria/eventos": {"get"},
    "/api/v1/auditoria/verificar": {"post"},
    # B-30 · catalogos
    "/api/v1/catalogos/entes": {"get", "post"},
    "/api/v1/catalogos/entes/{ente_id}": {"put"},
    "/api/v1/catalogos/dependencias": {"get", "post"},
    "/api/v1/catalogos/dependencias/{dependencia_id}": {"put"},
    "/api/v1/catalogos/configuracion": {"get"},
    "/api/v1/catalogos/dependencias/{dependencia_id}/plantilla": {"get", "put"},
    "/api/v1/catalogos/plantillas": {"get"},
    # B-31 · directorio
    "/api/v1/directorio/organismos": {"get"},
    "/api/v1/directorio/responsables": {"get", "put"},
    # B-33 · actividad y cruces
    "/api/v1/actividad/perfiles": {"get"},
    "/api/v1/actividad/accesos": {"get"},
    "/api/v1/actividad/notificaciones": {"get", "post"},
    "/api/v1/actividad/informes": {"get", "post"},
    "/api/v1/cruces/temas": {"get", "put"},
    "/api/v1/cruces/revisiones": {"get", "put"},
    # B-32 · historico
    "/api/v1/historico/radicados": {"get"},
    "/api/v1/historico/cargas": {"post"},
    # B-35 · requerimientos
    "/api/v1/requerimientos": {"get", "post"},
    "/api/v1/requerimientos/{requerimiento_id}/cierre": {"post"},
    "/api/v1/requerimientos/{requerimiento_id}/escalamientos": {"post"},
    "/api/v1/requerimientos/{requerimiento_id}/correccion": {"post"},
    "/api/v1/requerimientos/{requerimiento_id}/reapertura": {"post"},
    "/api/v1/requerimientos/cierre-orfeo/revision": {"post"},
    "/api/v1/requerimientos/cierre-orfeo": {"post"},
    "/api/v1/requerimientos/orfeo/solicitudes": {"post"},
    "/api/v1/requerimientos/orfeo/solicitudes/ultima": {"get"},
    "/api/v1/requerimientos/soportes/enlace": {"post"},
    # B-37 · sistema y cuentas
    "/api/v1/sistema/configuracion": {"get", "patch"},
    "/api/v1/sistema/errores": {"post"},
    "/api/v1/sistema/resumen/prueba": {"post"},
    "/api/v1/sistema/avisos/vista-previa": {"get"},
    "/api/v1/sistema/avisos-requerimientos/vista-previa": {"get"},  # script 66
    "/api/v1/sistema/respaldos": {"get", "post"},
    "/api/v1/sistema/respaldos/{nombre}/enlace": {"get"},
    "/api/v1/sistema/eventos": {"get"},
    "/api/v1/sistema/eventos/{evento_id}": {"patch"},
    "/api/v1/sistema/cargas": {"get"},
    "/api/v1/cuentas": {"get"},
    "/api/v1/cuentas/acciones": {"post"},
    "/api/v1/cuentas/{cuenta_id}/clave-temporal": {"post"},
    "/api/v1/cuentas/{cuenta_id}": {"patch"},
    # B-36 · planes, parte 1 (lectura)
    "/api/v1/planes/datos": {"get"},
    "/api/v1/planes": {"get", "post"},
    "/api/v1/planes/{plan_id}": {"get", "put", "delete"},
    # B-36 · planes, parte 2 (escrituras de plan, hallazgo, acción y traslado)
    "/api/v1/planes/hallazgos": {"post"},
    "/api/v1/planes/hallazgos/{hallazgo_id}": {"put", "delete"},
    "/api/v1/planes/acciones": {"post"},
    "/api/v1/planes/acciones/{accion_id}": {"put", "delete"},
    "/api/v1/planes/traslados": {"post"},
    "/api/v1/planes/traslados/{traslado_id}": {"put", "delete"},
    # B-36 · planes, parte 3 (avances y documentos)
    "/api/v1/planes/acciones/{accion_id}/avances": {"post"},
    "/api/v1/planes/avances/{avance_id}/revision": {"post"},
    "/api/v1/planes/documentos": {"post"},
    "/api/v1/planes/documentos/{documento_id}/contenido": {"get"},
    "/api/v1/planes/documentos/{documento_id}": {"patch", "delete"},
    "/api/v1/planes/archivos/inventario": {"get"},
    "/api/v1/planes/archivos/contenido": {"post"},
    # B-36 · planes, parte 4 (importación, papelera, prórrogas, informes, formulación y SIA)
    "/api/v1/planes/importaciones": {"post"},
    "/api/v1/planes/papelera": {"get"},
    "/api/v1/planes/papelera/{audit_id}/restauracion": {"post"},
    "/api/v1/planes/prorrogas": {"post"},
    "/api/v1/planes/prorrogas/{prorroga_id}": {"put"},
    "/api/v1/planes/prorrogas/{prorroga_id}/resolucion": {"post"},
    "/api/v1/planes/informes": {"post"},
    "/api/v1/planes/informes/buscar": {"post"},
    "/api/v1/planes/informes/{informe_id}": {"put"},
    "/api/v1/planes/hallazgos/{hallazgo_id}/envio": {"post"},
    "/api/v1/planes/hallazgos/{hallazgo_id}/revision": {"post"},
    "/api/v1/planes/{plan_id}/sia": {"post"},
    "/api/v1/planes/{plan_id}/plan-firmado": {"post"},
    # Script 60 · eliminar con motivo
    "/api/v1/planes/{plan_id}/eliminacion": {"post"},
    "/api/v1/planes/hallazgos/{hallazgo_id}/eliminacion": {"post"},
    "/api/v1/planes/acciones/{accion_id}/eliminacion": {"post"},
}


def test_el_contrato_describe_salud() -> None:
    contrato = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))
    assert contrato["openapi"].startswith("3.")
    assert {ruta: set(metodos) for ruta, metodos in contrato["paths"].items()} == RUTAS_ESPERADAS
    assert set(contrato["components"]["schemas"]["Salud"]["properties"]) == {"estado", "version", "commit"}


def test_el_perfil_tiene_los_nombres_del_contrato_de_la_3_0() -> None:
    """``Perfil`` de ``frontend/src/datos/contratos/index.ts:89-96``: id, correo, nombre, rol, dependenciaId, activo."""
    contrato = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))
    perfil = contrato["components"]["schemas"]["PerfilRespuesta"]
    assert set(perfil["properties"]) == {"id", "correo", "nombre", "rol", "dependenciaId", "activo"}
    assert set(perfil["properties"]["rol"]["enum"]) == {"admin", "alcalde", "secretario", "enlace", "control_interno"}


def test_la_generacion_es_estable() -> None:
    assert a_texto(openapi_de_referencia()) == a_texto(openapi_de_referencia())


def test_la_revision_falla_si_el_archivo_esta_desactualizado(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    viejo = tmp_path / "openapi.json"
    viejo.write_text(json.dumps({"openapi": "3.1.0", "paths": {}}), encoding="utf-8")
    monkeypatch.setattr(modulo, "RUTA_OPENAPI", viejo)
    assert main(["--revisar"]) == 1  # desactualizado: falla
    assert main([]) == 0  # lo reescribe
    assert main(["--revisar"]) == 0  # ahora está al día
    assert json.loads(viejo.read_text(encoding="utf-8")) == openapi_de_referencia()


def test_en_desarrollo_la_app_sirve_el_mismo_contrato(cliente: TestClient) -> None:
    servido = cliente.get("/openapi.json").json()
    assert "/salud" in servido["paths"]


def test_auditoria_tiene_los_nombres_del_contrato_de_la_3_0() -> None:
    """``EventoAuditoria`` y ``ResultadoVerificacion`` de ``frontend/src/dominio/auditoria.ts:6-22``."""
    esquemas = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))["components"]["schemas"]
    assert set(esquemas["EventoRespuesta"]["properties"]) == {
        "id",
        "tabla",
        "accion",
        "registro_id",
        "usuario",
        "payload",
        "cambios",
        "prev_hash",
        "hash",
        "created_at",
    }
    assert set(esquemas["VerificacionRespuesta"]["properties"]) == {"ok", "total", "primer_id_roto"}
