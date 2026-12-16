"""B-36, parte 1: las formas de la lectura de ``planes`` son las que espera la 3.0 y las columnas son las de la base.

Fuentes leídas por la prueba (si cambian, la prueba falla hasta revisarlas junto con el backend):
- ``frontend/src/dominio/planes.ts``: interfaces ``Plan``, ``Hallazgo``, ``Accion``, ``Avance``, ``Traslado``,
  ``Prorroga``, ``InformeAvance``, ``DocumentoArchivo`` y ``DatosPlanes``;
- ``frontend/src/datos/contratos/index.ts``: ``datos(): Promise<DatosPlanes>``;
- ``supabase/huella_esquema.json``: columnas, tipos y nulos de cada tabla (el esquema de los scripts del repositorio).

Cada respuesta lleva TODAS las columnas de su tabla (la 3.0 hace ``select('*')``) y por tanto al menos los campos de
la interfaz; los opcionales de la interfaz (``campo?:``) pueden ser nulos en la base.
"""

from __future__ import annotations

import json
import re
from typing import Any

import pytest

from control_entes.herramientas.openapi import RUTA_OPENAPI
from control_entes.modules.planes.dominio.modelos import TABLAS, TIPOS_CONOCIDOS, Tabla
from tests.conftest import RAIZ_REPOSITORIO
from tests.contrato.test_contratos_catalogos_directorio import campos_de_interfaz

DOMINIO = RAIZ_REPOSITORIO / "frontend" / "src" / "dominio" / "planes.ts"
CONTRATOS = RAIZ_REPOSITORIO / "frontend" / "src" / "datos" / "contratos" / "index.ts"
HUELLA = RAIZ_REPOSITORIO / "supabase" / "huella_esquema.json"

# tabla -> (interfaz de la 3.0, esquema de la API, campo de DatosPlanes)
CORRESPONDENCIA: dict[str, tuple[str, str, str]] = {
    "pm_planes": ("Plan", "PlanRespuesta", "planes"),
    "pm_hallazgos": ("Hallazgo", "HallazgoRespuesta", "hallazgos"),
    "pm_acciones": ("Accion", "AccionRespuesta", "acciones"),
    "pm_avances": ("Avance", "AvanceRespuesta", "avances"),
    "pm_traslados": ("Traslado", "TrasladoRespuesta", "traslados"),
    "pm_prorrogas": ("Prorroga", "ProrrogaRespuesta", "prorrogas"),
    "pm_informes_avance": ("InformeAvance", "InformeAvanceRespuesta", "informes"),
    "archivo_documentos": ("DocumentoArchivo", "DocumentoArchivoRespuesta", "documentos"),
}
JSON_DE_TIPO = {
    "uuid": "string",
    "text": "string",
    "date": "string",
    "timestamp with time zone": "string",
    "numeric(14,2)": "number",
    "numeric(18,2)": "number",
    "numeric(6,2)": "number",
    "bigint": "integer",
    "integer": "integer",
    "smallint": "integer",
    "text[]": "array",
}


def _openapi() -> dict[str, Any]:
    datos: dict[str, Any] = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))
    return datos


def _huella(tabla: str) -> dict[str, tuple[str, bool]]:
    columnas = json.loads(HUELLA.read_text(encoding="utf-8"))["columnas"]
    return {c["columna"]: (c["tipo"], bool(c["nula"])) for c in columnas if c["tabla"] == tabla}


def _tipos(propiedad: dict[str, Any]) -> set[str]:
    if "anyOf" in propiedad:
        return {str(o.get("type")) for o in propiedad["anyOf"]}
    return {str(propiedad["type"])} if "type" in propiedad else set()


def test_las_tablas_son_las_de_la_correspondencia() -> None:
    assert {t.nombre for t in TABLAS} == set(CORRESPONDENCIA)


@pytest.mark.parametrize("tabla", TABLAS, ids=lambda t: t.nombre)
def test_las_columnas_del_backend_son_las_de_la_huella(tabla: Tabla) -> None:
    assert {c.nombre: (c.tipo, c.nula) for c in tabla.columnas} == _huella(tabla.nombre)
    assert all(c.tipo in TIPOS_CONOCIDOS for c in tabla.columnas)


@pytest.mark.parametrize("tabla", TABLAS, ids=lambda t: t.nombre)
def test_la_respuesta_tiene_todas_las_columnas_con_su_tipo_y_nulos(tabla: Tabla) -> None:
    _interfaz, esquema, _campo = CORRESPONDENCIA[tabla.nombre]
    modelo = _openapi()["components"]["schemas"][esquema]
    assert set(modelo["properties"]) == {c.nombre for c in tabla.columnas}
    assert set(modelo["required"]) == {c.nombre for c in tabla.columnas}  # siempre presentes, como select *
    assert modelo["additionalProperties"] is False
    for c in tabla.columnas:
        tipos = _tipos(modelo["properties"][c.nombre])
        if c.tipo == "jsonb":
            assert tipos == set(), c.nombre  # cualquier JSON
            continue
        esperado = {JSON_DE_TIPO[c.tipo]} | ({"null"} if c.nula else set())
        assert tipos == esperado, c.nombre


@pytest.mark.parametrize("tabla", TABLAS, ids=lambda t: t.nombre)
def test_la_respuesta_cubre_la_interfaz_de_la_3_0(tabla: Tabla) -> None:
    interfaz, esquema, _campo = CORRESPONDENCIA[tabla.nombre]
    campos = campos_de_interfaz(DOMINIO.read_text(encoding="utf-8"), interfaz)
    propiedades = _openapi()["components"]["schemas"][esquema]["properties"]
    assert set(campos) <= set(propiedades), set(campos) - set(propiedades)
    nulas = {c.nombre for c in tabla.columnas if c.nula}
    # un campo obligatorio de la interfaz que la base deja nulo sería un error de tipos en la 3.0: hoy solo los que
    # la interfaz ya declara «| null» (se revisan aquí uno por uno)
    cuerpo = re.search(rf"export interface {interfaz} \{{(.*?)\n\}}", DOMINIO.read_text(encoding="utf-8"), re.DOTALL)
    assert cuerpo
    lineas = {m.group(1): m.group(2) for m in re.finditer(r"^\s*(\w+)\??: (.*)$", cuerpo.group(1), re.MULTILINE)}
    for campo, obligatorio in campos.items():
        if obligatorio and campo in nulas:
            assert "| null" in lineas[campo], campo


def test_datos_es_el_datos_planes_de_la_3_0() -> None:
    assert "datos(): Promise<DatosPlanes>;" in CONTRATOS.read_text(encoding="utf-8")
    campos = campos_de_interfaz(DOMINIO.read_text(encoding="utf-8"), "DatosPlanes")
    modelo = _openapi()["components"]["schemas"]["DatosPlanesRespuesta"]
    assert set(modelo["properties"]) == set(campos)
    assert set(modelo["required"]) == set(campos)  # el backend siempre manda todo (v19... y las listas)
    for tabla, (_interfaz, esquema, campo) in CORRESPONDENCIA.items():
        propiedad = modelo["properties"][campo]
        assert propiedad["type"] == "array", tabla
        assert propiedad["items"]["$ref"].endswith("/" + esquema), tabla
    for bandera in ("v19", "v20", "v28", "v31", "v43"):
        assert modelo["properties"][bandera]["type"] == "boolean"


def test_las_columnas_que_la_3_0_pregunta_para_v19_v28_y_v31_existen_en_la_huella() -> None:
    # supabase/index.ts:597 (direccion_tecnica), :613 (formulacion_estado) y :615 (daci_verificacion); v20 = las
    # tablas pm_prorrogas, pm_informes_avance y archivo_documentos (:600-610)
    assert "direccion_tecnica" in _huella("pm_planes")
    assert "formulacion_estado" in _huella("pm_hallazgos")
    assert "daci_verificacion" in _huella("pm_acciones")
    for tabla in ("pm_prorrogas", "pm_informes_avance", "archivo_documentos"):
        assert _huella(tabla), tabla


def test_rutas_de_lectura_y_detalle() -> None:
    rutas = _openapi()["paths"]
    assert set(rutas["/api/v1/planes/datos"]) == {"get"}
    assert set(rutas["/api/v1/planes"]) == {"get", "post"}
    assert set(rutas["/api/v1/planes/{plan_id}"]) == {"get", "put", "delete"}  # delete: parte 2 (pm_eliminar_plan)
    parametro = rutas["/api/v1/planes/{plan_id}"]["get"]["parameters"][0]
    assert (parametro["name"], parametro["in"], parametro["schema"]["format"]) == ("plan_id", "path", "uuid")
    detalle = _openapi()["components"]["schemas"]["PlanDetalleRespuesta"]
    assert set(detalle["properties"]) == {"plan"} | {c for _i, _e, c in CORRESPONDENCIA.values()} - {"planes"}
