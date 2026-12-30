"""B-36, parte 2: los cuerpos de las escrituras de ``planes`` son los que escribe la 3.0 y caben en la base.

Fuentes leídas por la prueba (si cambian, la prueba falla hasta revisarlas junto con el backend):
- ``frontend/src/features/planes/*.tsx`` y ``frontend/src/dominio/seguimiento-daci.ts``: cada columna que el backend
  acepta aparece escrita como ``columna:`` (u ``o.columna =``) en alguna pantalla de la 3.0 (no se acepta nada que la
  3.0 no escriba);
- ``frontend/src/datos/contratos/index.ts``: ``guardar``, ``eliminar`` y ``eliminarPlan``;
- ``supabase/huella_esquema.json`` (por ``modelos.COLUMNAS_*``): toda columna existe y, al crear, admite nulo solo si
  la base lo admite.
"""

from __future__ import annotations

import json
import re
import types
from typing import Any, Union, get_args, get_origin

import pytest
from pydantic import BaseModel

from control_entes.herramientas.openapi import RUTA_OPENAPI
from control_entes.modules.planes.api.esquemas_escritura import (
    AccionCambios,
    AccionNueva,
    HallazgoCambios,
    HallazgoNuevo,
    PlanCambios,
    PlanNuevo,
    TrasladoCambios,
    TrasladoNuevo,
)
from control_entes.modules.planes.dominio.escrituras import (
    COLUMNAS_AL_ACTUALIZAR,
    COLUMNAS_AL_CREAR,
    OPCIONALES_AL_CREAR,
    TIPOS_DE_COLUMNA,
    Tipo,
)
from tests.conftest import RAIZ_REPOSITORIO

FRONTEND = RAIZ_REPOSITORIO / "frontend" / "src"
CONTRATOS = FRONTEND / "datos" / "contratos" / "index.ts"
MODELOS: dict[Tipo, tuple[type[BaseModel], type[BaseModel]]] = {
    "plan": (PlanNuevo, PlanCambios),
    "hall": (HallazgoNuevo, HallazgoCambios),
    "acc": (AccionNueva, AccionCambios),
    "tras": (TrasladoNuevo, TrasladoCambios),
}
TIPOS: list[Tipo] = ["plan", "hall", "acc", "tras"]


def _admite_nulo(anotacion: Any) -> bool:
    origen = get_origin(anotacion)
    if origen in (Union, types.UnionType):
        return type(None) in get_args(anotacion)
    return False


def _fuentes_de_la_3_0() -> str:
    archivos = [*sorted((FRONTEND / "features" / "planes").glob("*.tsx")), FRONTEND / "dominio" / "seguimiento-daci.ts"]
    return "\n".join(a.read_text(encoding="utf-8") for a in archivos)


@pytest.mark.parametrize("tipo", TIPOS)
def test_los_modelos_son_las_columnas_del_dominio(tipo: Tipo) -> None:
    nuevo, cambios = MODELOS[tipo]
    assert tuple(nuevo.model_fields) == COLUMNAS_AL_CREAR[tipo]
    assert tuple(cambios.model_fields) == COLUMNAS_AL_ACTUALIZAR[tipo]
    assert nuevo.model_config.get("extra") == "forbid"
    assert cambios.model_config.get("extra") == "forbid"
    # Al crear todo es obligatorio, salvo el motivo del cierre (script 60: solo llega si el plan nace «Cerrado»)
    assert {n for n, campo in nuevo.model_fields.items() if not campo.is_required()} == (
        OPCIONALES_AL_CREAR if tipo == "plan" else set()
    )
    assert not any(campo.is_required() for campo in cambios.model_fields.values())


@pytest.mark.parametrize("tipo", TIPOS)
def test_al_crear_admite_nulo_solo_donde_la_base_lo_admite(tipo: Tipo) -> None:
    nuevo, _cambios = MODELOS[tipo]
    for nombre, campo in nuevo.model_fields.items():
        assert _admite_nulo(campo.annotation) == TIPOS_DE_COLUMNA[tipo][nombre].nula, nombre


@pytest.mark.parametrize("tipo", TIPOS)
def test_cada_columna_aceptada_la_escribe_alguna_pantalla_de_la_3_0(tipo: Tipo) -> None:
    fuentes = _fuentes_de_la_3_0()
    for columna in {*COLUMNAS_AL_CREAR[tipo], *COLUMNAS_AL_ACTUALIZAR[tipo]}:
        assert re.search(rf"\b{columna}\s*:|\.{columna}\s*=[^=]", fuentes), columna  # «columna:» u «o.columna =»


def test_el_contrato_de_la_3_0_tiene_guardar_eliminar_y_eliminar_plan() -> None:
    fuente = CONTRATOS.read_text(encoding="utf-8")
    assert "tipo: 'plan' | 'hall' | 'acc' | 'pror' | 'inf' | 'tras'" in fuente
    # Script 60: el motivo de la eliminación (opcional en el tipo: el traslado no lo lleva)
    assert "eliminar(tipo: 'hall' | 'acc' | 'tras', id: string, motivo?: string): Promise<void>;" in fuente
    assert "eliminarPlan(id: string, motivo?: string): Promise<void>;" in fuente


def test_rutas_de_escritura_en_openapi() -> None:
    rutas = json.loads(RUTA_OPENAPI.read_text(encoding="utf-8"))["paths"]
    ruta_de = {"plan": "", "hall": "/hallazgos", "acc": "/acciones", "tras": "/traslados"}  # AD-40
    assert set(ruta_de) == set(TIPOS)
    assert set(rutas["/api/v1/planes/{plan_id}"]) == {"get", "put", "delete"}
    for tipo, parametro in (("hall", "hallazgo_id"), ("acc", "accion_id"), ("tras", "traslado_id")):
        assert set(rutas[f"/api/v1/planes{ruta_de[tipo]}/{{{parametro}}}"]) == {"put", "delete"}, tipo
    for tipo in TIPOS:
        cuerpo = rutas[f"/api/v1/planes{ruta_de[tipo]}"]["post"]["requestBody"]["content"]["application/json"]["schema"]
        assert cuerpo["$ref"].endswith(MODELOS[tipo][0].__name__)
