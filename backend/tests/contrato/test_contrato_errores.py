"""AD-32 (DISENO_BACKEND §24): el contrato publicado describe los errores reales (RFC 9457) y la autenticación Bearer.

* Toda ruta con sesión declara ``bearerAuth``, 401, 403, 429 y 503; las públicas no.
* El 422 se declara con ``Problema`` en ``application/problem+json`` (no con ``HTTPValidationError``).
* Toda operación con cuerpo declara 413.
* La tabla de errores propios (``core/contrato_openapi.ERRORES_DE_LA_RUTA``) cubre EXACTAMENTE las rutas con sesión.
* Lo que la API responde de verdad cumple el esquema declarado, y todo estado observado al recorrer TODAS las rutas
  (sin sesión y como admin, sin base) está declarado en su operación.
"""

from __future__ import annotations

import json
import re
from typing import Any

import pytest
from fastapi.routing import APIRoute, iter_route_contexts
from fastapi.testclient import TestClient

from control_entes.core import contrato_openapi
from control_entes.core.contrato_openapi import (
    ERRORES_DE_LA_RUTA,
    ESQUEMA_SEGURIDAD,
    ESTADOS_DE_LA_TABLA,
    NOMBRE_PROBLEMA,
    NOMBRES_DE_RESPUESTA,
    clave_de_operacion,
)
from control_entes.core.errores import TIPO_CONTENIDO, Codigo
from control_entes.core.permisos import politicas_de_ruta
from control_entes.core.sesion import Rol
from control_entes.herramientas.openapi import RUTA_OPENAPI, config_de_referencia, openapi_de_referencia
from control_entes.main import crear_app
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba

PUBLICAS = {("GET", "/salud"), ("GET", "/salud/lista"), ("GET", "/api/v1/interruptor")}


def _contrato() -> dict[str, Any]:
    """El contrato que genera la aplicación AHORA (no el archivo): así una falla del generador se ve aquí mismo. Que
    ``backend/openapi.json`` sea idéntico lo exige ``test_el_archivo_versionado_es_el_que_genera_la_aplicacion``."""
    return openapi_de_referencia()


def test_el_archivo_versionado_es_el_que_genera_la_aplicacion() -> None:
    assert json.loads(RUTA_OPENAPI.read_text(encoding="utf-8")) == openapi_de_referencia()


def _operaciones(contrato: dict[str, Any]) -> list[tuple[str, str, dict[str, Any]]]:
    return sorted(
        ((m.upper(), ruta, op) for ruta, metodos in contrato["paths"].items() for m, op in metodos.items()),
        key=lambda x: (x[1], x[0]),
    )


def _rutas_con_sesion() -> set[str]:
    app = crear_app(config_de_referencia())
    claves: set[str] = set()
    for contexto in iter_route_contexts(app.routes):
        original = contexto.original_route
        if isinstance(original, APIRoute) and any(p.tipo != "publico" for p in politicas_de_ruta(original)):
            claves.update(clave_de_operacion(m, contexto.path or "") for m in contexto.methods or [])
    return claves


def _estados(operacion: dict[str, Any]) -> set[int]:
    return {int(e) for e in operacion["responses"]}


def _resolver(contrato: dict[str, Any], respuesta: dict[str, Any]) -> dict[str, Any]:
    if "$ref" in respuesta:
        nombre = respuesta["$ref"].rsplit("/", 1)[1]
        resuelta: dict[str, Any] = contrato["components"]["responses"][nombre]
        return resuelta
    return respuesta


def test_el_esquema_de_seguridad_es_bearer_jwt() -> None:
    esquema = _contrato()["components"]["securitySchemes"][ESQUEMA_SEGURIDAD]
    assert (esquema["type"], esquema["scheme"], esquema["bearerFormat"]) == ("http", "bearer", "JWT")


def test_toda_ruta_con_sesion_declara_bearer_401_403_429_y_503() -> None:
    contrato = _contrato()
    con_sesion = _rutas_con_sesion()
    faltan: list[str] = []
    revisadas = 0
    for metodo, ruta, op in _operaciones(contrato):
        if clave_de_operacion(metodo, ruta) not in con_sesion:
            continue
        revisadas += 1
        if op.get("security") != [{ESQUEMA_SEGURIDAD: []}]:
            faltan.append(f"{metodo} {ruta}: sin bearerAuth")
        for estado in (401, 403, 429, 503):
            if str(estado) not in op["responses"]:
                faltan.append(f"{metodo} {ruta}: sin {estado}")
    # 98 operaciones (88 + 3 eliminaciones con motivo del 60 + la corrección del 62 + la reapertura del 63 + la vista
    # previa del aviso de requerimientos del 66 + la revisión y el cierre con ORFEO del 70 + pedir y leer la
    # solicitud de «Conectar con ORFEO» del 71) menos /salud, /salud/lista y /api/v1/interruptor
    assert revisadas == len(con_sesion) == 95
    assert faltan == []


def test_las_rutas_publicas_no_piden_token() -> None:
    for metodo, ruta, op in _operaciones(_contrato()):
        if (metodo, ruta) in PUBLICAS:
            assert "security" not in op, ruta
            assert not {"401", "403"} & set(op["responses"]), ruta


def test_el_422_se_declara_como_problema_en_problem_json_y_no_como_el_de_fastapi() -> None:
    contrato = _contrato()
    texto = json.dumps(contrato)
    assert "HTTPValidationError" not in texto
    assert '"ValidationError"' not in texto
    con_422 = 0
    for metodo, ruta, op in _operaciones(contrato):
        for estado, respuesta in op["responses"].items():
            if int(estado) < 400:
                continue
            if (metodo, ruta) == ("GET", "/salud/lista"):  # su 503 es SaludLista (solo estados), a propósito
                continue
            resuelta = _resolver(contrato, respuesta)
            contenido = resuelta["content"]
            assert list(contenido) == [TIPO_CONTENIDO], f"{metodo} {ruta} {estado}"
            assert contenido[TIPO_CONTENIDO]["schema"] == {"$ref": f"#/components/schemas/{NOMBRE_PROBLEMA}"}
            con_422 += estado == "422"
    assert con_422 >= 55  # los 55 que FastAPI ya declaraba (AUDITORIA_DATIC_BLOQUE_C, AD-32) y los de negocio


def test_el_esquema_problema_tiene_los_campos_de_cuerpo_problema() -> None:
    problema = _contrato()["components"]["schemas"][NOMBRE_PROBLEMA]
    assert set(problema["required"]) == {"type", "title", "status", "detail", "instance", "codigo", "id_peticion"}
    assert set(problema["properties"]) == set(problema["required"]) | {"errores"}
    assert set(problema["properties"]["codigo"]["enum"]) == {c.value for c in Codigo}


def test_toda_operacion_con_cuerpo_declara_413() -> None:
    con_cuerpo = 0
    for metodo, ruta, op in _operaciones(_contrato()):
        if "requestBody" in op or "x-tope-cuerpo-bytes" in op:
            con_cuerpo += 1
            assert "413" in op["responses"], f"{metodo} {ruta}"
    assert con_cuerpo > 30


def test_la_tabla_de_errores_cubre_exactamente_las_rutas_con_sesion() -> None:
    assert set(ERRORES_DE_LA_RUTA) == _rutas_con_sesion()
    for clave, estados in ERRORES_DE_LA_RUTA.items():
        assert estados <= ESTADOS_DE_LA_TABLA, clave


def test_cada_estado_de_la_tabla_queda_declarado_en_su_operacion() -> None:
    contrato = _contrato()
    for metodo, ruta, op in _operaciones(contrato):
        estados = ERRORES_DE_LA_RUTA.get(clave_de_operacion(metodo, ruta), frozenset())
        assert estados <= _estados(op), f"{metodo} {ruta}"
    assert set(contrato["components"]["responses"]) == set(NOMBRES_DE_RESPUESTA.values())


def test_una_ruta_con_sesion_sin_clasificar_recibe_igual_los_errores_generales(monkeypatch: pytest.MonkeyPatch) -> None:
    """Si falta en la tabla, la generación no se rompe (``/openapi.json`` en desarrollo sigue sirviendo): la ruta queda
    con 401/403/429/503 y Bearer, y
    ``test_la_tabla_de_errores_cubre_exactamente_las_rutas_con_sesion`` es la que falla."""
    incompleta = dict(ERRORES_DE_LA_RUTA)
    del incompleta["POST /api/v1/historico/cargas"]
    monkeypatch.setattr(contrato_openapi, "ERRORES_DE_LA_RUTA", incompleta)
    op = crear_app(config_de_referencia()).openapi()["paths"]["/api/v1/historico/cargas"]["post"]
    assert {401, 403, 429, 503} <= _estados(op)
    assert 409 not in _estados(op)


# --- Lo declarado coincide con lo que la API responde ----------


def _cumple_problema(contrato: dict[str, Any], cuerpo: dict[str, Any]) -> None:
    esquema = contrato["components"]["schemas"][NOMBRE_PROBLEMA]
    tipos = {"string": str, "integer": int, "array": list}
    assert set(esquema["required"]) <= set(cuerpo)
    assert set(cuerpo) <= set(esquema["properties"])
    for campo, valor in cuerpo.items():
        assert isinstance(valor, tipos[esquema["properties"][campo]["type"]]), campo
    assert cuerpo["codigo"] in esquema["properties"]["codigo"]["enum"]
    campo = contrato["components"]["schemas"]["ErrorDeCampo"]
    for error in cuerpo.get("errores", []):
        assert set(error) == set(campo["required"]) == set(campo["properties"])


def test_el_422_real_cumple_el_esquema_declarado() -> None:
    contrato = _contrato()
    perfiles = PerfilesSimulados()
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    with TestClient(app) as cliente:
        r = cliente.post(
            "/api/v1/historico/cargas", headers=cabecera(token_de(perfiles.agregar(Rol.ADMIN))), json={"vigencias": "x"}
        )
    assert r.status_code == 422
    assert r.headers["content-type"].startswith(TIPO_CONTENIDO)
    assert r.json()["errores"]  # la lista de campos que el contrato ahora describe
    _cumple_problema(contrato, r.json())


def test_el_401_real_cumple_el_esquema_y_la_cabecera_declarados() -> None:
    contrato = _contrato()
    with TestClient(crear_app(config_de_prueba())) as cliente:
        r = cliente.get("/api/v1/identidad/yo")
    assert r.status_code == 401
    assert r.headers["content-type"].startswith(TIPO_CONTENIDO)
    declarada = _resolver(contrato, contrato["paths"]["/api/v1/identidad/yo"]["get"]["responses"]["401"])
    assert "WWW-Authenticate" in declarada["headers"]
    assert r.headers["www-authenticate"] == "Bearer"
    _cumple_problema(contrato, r.json())


def _con_valores(plantilla: str) -> str:
    def valor(m: re.Match[str]) -> str:
        return "1" if m.group(1).endswith(("ente_id", "dependencia_id")) else "00000000-0000-4000-8000-000000000000"

    return re.sub(r"\{([^}]+)\}", valor, plantilla)


@pytest.mark.parametrize("perfil", ["sin_sesion", "admin"])
def test_todo_estado_de_error_observado_esta_declarado_en_su_operacion(perfil: str) -> None:
    """Sin base, sin almacén y sin funciones: cada operación responde 401, 403, 422, 503... y debe estar declarado."""
    contrato = _contrato()
    perfiles = PerfilesSimulados()
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    h = cabecera(token_de(perfiles.agregar(Rol.ADMIN))) if perfil == "admin" else {}
    sin_declarar: list[str] = []
    observados: set[int] = set()
    with TestClient(app, raise_server_exceptions=False) as cliente:
        for metodo, ruta, op in _operaciones(contrato):
            r = cliente.request(metodo, _con_valores(ruta), headers=h, json={} if metodo != "GET" else None)
            observados.add(r.status_code)
            if r.status_code >= 400 and r.status_code not in _estados(op):
                sin_declarar.append(f"{metodo} {ruta} → {r.status_code}")
    assert sin_declarar == []
    assert {401} <= observados if perfil == "sin_sesion" else {422, 503} <= observados


def test_el_contrato_servido_en_desarrollo_trae_los_errores_y_el_bearer() -> None:
    with TestClient(crear_app(config_de_prueba())) as cliente:
        servido = cliente.get("/openapi.json").json()
    referencia = openapi_de_referencia()
    assert servido["components"]["securitySchemes"] == referencia["components"]["securitySchemes"]
    assert servido["components"]["responses"] == referencia["components"]["responses"]
    assert "401" in servido["paths"]["/api/v1/identidad/yo"]["get"]["responses"]
