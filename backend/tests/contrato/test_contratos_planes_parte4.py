"""B-36, parte 4: los cuerpos y respuestas son los de la 3.0 y caben en la base.

Fuentes leídas por la prueba (si cambian, la prueba falla hasta revisarlas junto con el backend):
- ``frontend/src/dominio/planes-importar.ts``: interfaces ``PlanImp``, ``HallazgoCarga``, ``AccionCarga`` y
  ``CargaPlan``; ``features/planes/Importar.tsx`` y ``dominio/planes-norma.ts`` (las llaves que agregan al plan);
- ``frontend/src/features/planes/Norma.tsx``: lo que manda ``guardar('pror', …)`` y ``guardar('inf', …)``;
- ``frontend/src/dominio/planes-memoria.ts``: ``ElementoPapelera``;
- ``supabase/huella_esquema.json``: columnas de ``pm_prorrogas`` y ``pm_informes_avance`` y lo que devuelven
  ``pm_papelera`` y ``pm_buscar_informe``.
"""

from __future__ import annotations

import json
import re
import types
from typing import Any, Union, get_args, get_origin

import pytest
from pydantic import BaseModel

from control_entes.herramientas.openapi import RUTA_OPENAPI
from control_entes.modules.planes.api.esquemas_parte4 import (
    AccionImportada,
    CargaPlanCuerpo,
    ElementoPapeleraRespuesta,
    HallazgoImportado,
    InformeCambios,
    InformeEncontrado,
    InformeNuevo,
    PlanImportado,
    ProrrogaCambios,
    ProrrogaNueva,
)
from control_entes.modules.planes.dominio.parte4 import (
    COLUMNAS_AL_ACTUALIZAR_P4,
    COLUMNAS_AL_CREAR_P4,
    COLUMNAS_BUSCAR_INFORME,
    COLUMNAS_PAPELERA,
    MENSAJES_DE_RESTRICCION_P4,
    TIPOS_DE_COLUMNA_P4,
    TipoParte4,
)
from tests.conftest import RAIZ_REPOSITORIO

FRONTEND = RAIZ_REPOSITORIO / "frontend" / "src"
HUELLA: dict[str, Any] = json.loads((RAIZ_REPOSITORIO / "supabase" / "huella_esquema.json").read_text(encoding="utf-8"))
MODELOS: dict[TipoParte4, tuple[type[BaseModel], type[BaseModel]]] = {
    "pror": (ProrrogaNueva, ProrrogaCambios),
    "inf": (InformeNuevo, InformeCambios),
}
TABLAS: dict[TipoParte4, str] = {"pror": "pm_prorrogas", "inf": "pm_informes_avance"}


def _leer(relativa: str) -> str:
    return (FRONTEND / relativa).read_text(encoding="utf-8")


def _admite_nulo(anotacion: Any) -> bool:
    return get_origin(anotacion) in (Union, types.UnionType) and type(None) in get_args(anotacion)


def _interfaz(fuente: str, nombre: str) -> dict[str, bool]:
    """Campos de una ``interface`` de TypeScript: nombre → opcional (``campo?:``)."""
    m = re.search(rf"export interface {nombre} \{{\n(.*?)\n\}}", fuente, re.S)
    assert m is not None, nombre
    campos = re.findall(r"^\s+(\w+)(\??):", m.group(1), re.M)
    return {campo: opcional == "?" for campo, opcional in campos}


# --- prórrogas e informes -------------------------------------------------------------------------------------------


@pytest.mark.parametrize("tipo", ["pror", "inf"])
def test_los_modelos_son_las_columnas_del_dominio(tipo: TipoParte4) -> None:
    nuevo, cambios = MODELOS[tipo]
    assert tuple(nuevo.model_fields) == COLUMNAS_AL_CREAR_P4[tipo]
    assert tuple(cambios.model_fields) == COLUMNAS_AL_ACTUALIZAR_P4[tipo]
    assert nuevo.model_config.get("extra") == cambios.model_config.get("extra") == "forbid"
    assert all(c.is_required() for c in nuevo.model_fields.values())
    assert not any(c.is_required() for c in cambios.model_fields.values())


@pytest.mark.parametrize("tipo", ["pror", "inf"])
def test_al_crear_admite_nulo_solo_donde_la_base_lo_admite(tipo: TipoParte4) -> None:
    nuevo, _ = MODELOS[tipo]
    for nombre, campo in nuevo.model_fields.items():
        assert _admite_nulo(campo.annotation) == TIPOS_DE_COLUMNA_P4[tipo][nombre].nula, nombre


@pytest.mark.parametrize("tipo", ["pror", "inf"])
def test_las_columnas_existen_en_la_huella_con_su_tipo(tipo: TipoParte4) -> None:
    huella = {c["columna"]: c for c in HUELLA["columnas"] if c["tabla"] == TABLAS[tipo]}
    for nombre in COLUMNAS_AL_CREAR_P4[tipo]:
        assert nombre in huella, nombre
        assert huella[nombre]["tipo"] == TIPOS_DE_COLUMNA_P4[tipo][nombre].tipo, nombre
        assert huella[nombre]["nula"] == TIPOS_DE_COLUMNA_P4[tipo][nombre].nula, nombre


@pytest.mark.parametrize(("tipo", "marca"), [("pror", "guardar('pror', {"), ("inf", "guardar('inf', {")])
def test_son_exactamente_las_columnas_que_manda_la_3_0(tipo: TipoParte4, marca: str) -> None:
    norma = _leer("features/planes/Norma.tsx")
    inicio = norma.index(marca)
    bloque = norma[inicio : norma.index("});", inicio)]
    assert set(re.findall(r"^\s+(\w+)(?::|,)", bloque, re.M)) == set(COLUMNAS_AL_CREAR_P4[tipo])


def test_las_restricciones_traducidas_existen_en_la_huella() -> None:
    nombres = {r["nombre"] for r in HUELLA["restricciones"]} | {i["nombre"] for i in HUELLA["indices"]}
    assert set(MENSAJES_DE_RESTRICCION_P4) <= nombres


# --- importación ---------------------------------------------------------------------------------------------------


def test_la_accion_y_el_hallazgo_importados_son_las_interfaces_de_la_3_0() -> None:
    fuente = _leer("dominio/planes-importar.ts")
    assert set(AccionImportada.model_fields) == set(_interfaz(fuente, "AccionCarga"))
    assert set(HallazgoImportado.model_fields) == set(_interfaz(fuente, "HallazgoCarga"))
    assert set(CargaPlanCuerpo.model_fields) == set(_interfaz(fuente, "CargaPlan"))
    for modelo in (AccionImportada, HallazgoImportado, CargaPlanCuerpo, PlanImportado):
        assert modelo.model_config.get("extra") == "forbid"
        assert modelo.model_config.get("strict") is True


def test_el_plan_importado_es_plan_imp_mas_las_llaves_que_agrega_la_3_0() -> None:
    fuente = _leer("dominio/planes-importar.ts")
    plan_imp = _interfaz(fuente, "PlanImp")
    obligatorios = {n for n, c in PlanImportado.model_fields.items() if c.is_required()}
    opcionales = set(PlanImportado.model_fields) - obligatorios
    # PlanImp & { ente_id } (planes-importar.ts:1050): sus campos no opcionales + ente_id son obligatorios
    assert obligatorios == {n for n, opcional in plan_imp.items() if not opcional} | {"ente_id"}
    extras = {"requerimiento_id", "fecha_radicacion_informe", "resolucion", "plan_origen_id"}
    assert opcionales == {n for n, opcional in plan_imp.items() if opcional} | extras
    importar = _leer("features/planes/Importar.tsx")
    assert "requerimiento_id: sug?.id ?? null" in importar
    assert "fecha_radicacion_informe: sug?.fecha_radicacion ?? null" in importar
    norma = _leer("dominio/planes-norma.ts")
    assert "resolucion: p.resolucion || ''" in norma
    assert "plan_origen_id: p.id" in norma


def test_pm_importar_lee_cada_llave_que_el_backend_acepta() -> None:
    """Toda llave aceptada la lee ``pm_importar`` (39:270-371): ninguna se pierde en silencio. La lista de llaves que
    lee sale del texto del script vigente."""
    texto = (RAIZ_REPOSITORIO / "supabase" / "39_alinear_permisos_planes.sql").read_text(encoding="utf-8")
    inicio = texto.index("create or replace function public.pm_importar(p jsonb)")
    cuerpo = texto[inicio : texto.index("end $$;", inicio)]
    plan = set(re.findall(r"pl->>'(\w+)'", cuerpo))
    hallazgo = set(re.findall(r"h->>'(\w+)'", cuerpo)) | set(re.findall(r"h->'(\w+)'", cuerpo))
    accion = set(re.findall(r"a->>'(\w+)'", cuerpo))
    assert set(PlanImportado.model_fields) <= plan
    assert set(HallazgoImportado.model_fields) <= hallazgo
    assert set(AccionImportada.model_fields) <= accion
    assert re.search(r"p->>'archivo'", cuerpo)


# --- papelera y búsqueda ---------------------------------------------------------------------------------------------


def _devuelve(funcion: str) -> list[tuple[str, str]]:
    firma = next(f["devuelve"] for f in HUELLA["funciones"] if f["nombre"] == funcion)
    m = re.fullmatch(r"TABLE\((.*)\)", firma)
    assert m is not None
    return [(p.split(" ", 1)[0], p.split(" ", 1)[1]) for p in m.group(1).split(", ")]


@pytest.mark.parametrize(
    ("funcion", "columnas", "respuesta"),
    [
        ("pm_papelera_con_motivo", COLUMNAS_PAPELERA, ElementoPapeleraRespuesta),  # script 60
        ("pm_buscar_informe", COLUMNAS_BUSCAR_INFORME, InformeEncontrado),
    ],
)
def test_las_columnas_de_las_funciones_son_las_de_la_huella(
    funcion: str, columnas: tuple[Any, ...], respuesta: type[BaseModel]
) -> None:
    assert [(c.nombre, c.tipo) for c in columnas] == _devuelve(funcion)
    assert list(respuesta.model_fields) == [c.nombre for c in columnas]


def test_la_papelera_trae_todo_lo_que_usa_la_3_0() -> None:
    fuente = _leer("dominio/planes-memoria.ts")
    assert set(_interfaz(fuente, "ElementoPapelera")) <= set(ElementoPapeleraRespuesta.model_fields)


def test_las_rutas_estan_en_el_contrato_publicado() -> None:
    rutas = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))["paths"]
    for ruta in (
        "/api/v1/planes/importaciones",
        "/api/v1/planes/papelera",
        "/api/v1/planes/papelera/{audit_id}/restauracion",
        "/api/v1/planes/prorrogas",
        "/api/v1/planes/prorrogas/{prorroga_id}",
        "/api/v1/planes/prorrogas/{prorroga_id}/resolucion",
        "/api/v1/planes/informes",
        "/api/v1/planes/informes/{informe_id}",
        "/api/v1/planes/informes/buscar",
        "/api/v1/planes/hallazgos/{hallazgo_id}/envio",
        "/api/v1/planes/hallazgos/{hallazgo_id}/revision",
        "/api/v1/planes/{plan_id}/sia",
    ):
        assert ruta in rutas, ruta
