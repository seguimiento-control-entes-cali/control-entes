"""B-41/B-43: el flujo ``.github/workflows/backend-prueba-real.yml`` cumple lo prometido (revisión del texto; la
ejecución real la lanza Erika a mano en Actions)."""

from __future__ import annotations

import re
from typing import Any, cast

import yaml

from tests.conftest import RAIZ_REPOSITORIO
from tests.prueba_real.guardas import REF_PRODUCCION, REF_PRUEBA, VAR_URL

TEXTO = (RAIZ_REPOSITORIO / ".github" / "workflows" / "backend-prueba-real.yml").read_text(encoding="utf-8")
FLUJO = cast(dict[Any, Any], yaml.safe_load(TEXTO))
DISPARADORES = cast(dict[str, Any], FLUJO.get("on", FLUJO.get(True)))  # PyYAML lee la clave «on» como True
TRABAJO = cast(dict[str, Any], FLUJO["jobs"]["prueba-real"])
PASOS = cast(list[dict[str, Any]], TRABAJO["steps"])


def test_solo_se_dispara_a_mano() -> None:
    assert list(DISPARADORES) == ["workflow_dispatch"]


def test_permisos_minimos() -> None:
    assert FLUJO["permissions"] == {"contents": "read"}
    assert "permissions" not in TRABAJO


def test_acciones_fijadas_por_huella_y_sin_credenciales_persistentes() -> None:
    usos = [p["uses"] for p in PASOS if "uses" in p]
    assert usos
    for uso in usos:
        assert re.search(r"@[0-9a-f]{40}$", uso), f"{uso} no está fijada por huella"
    checkout = next(p for p in PASOS if str(p.get("uses", "")).startswith("actions/checkout@"))
    assert checkout["with"]["persist-credentials"] is False


def test_el_secreto_solo_llega_a_los_pasos_propios_y_nunca_a_acciones_de_terceros() -> None:
    assert re.findall(r"secrets\.(\w+)", TEXTO) == [VAR_URL, VAR_URL]
    assert "env" not in FLUJO
    assert "env" not in TRABAJO
    for paso in PASOS:
        if "uses" in paso:
            assert "env" not in paso
            assert "secrets." not in str(paso.get("with", ""))


def test_comprueba_que_no_es_produccion_antes_de_instalar_y_probar() -> None:
    nombres = [p.get("name", p.get("uses", "")) for p in PASOS]
    i_guarda = next(i for i, n in enumerate(nombres) if "NO es producción" in n)
    i_pruebas = next(i for i, n in enumerate(nombres) if n.startswith("Pruebas reales"))
    assert i_guarda < i_pruebas
    guarda = PASOS[i_guarda]["run"]
    assert "nocasematch" in guarda
    assert f"*{REF_PRODUCCION}*" in guarda
    assert f"*{REF_PRUEBA}*" in guarda
    assert 'echo "$CE_PRUEBA_BD_URL"' not in guarda  # nunca imprime la cadena


def test_corre_solo_las_pruebas_reales_y_las_exige() -> None:
    paso = next(p for p in PASOS if p.get("name", "").startswith("Pruebas reales"))
    assert "tests/prueba_real -m prueba_real" in paso["run"]
    assert paso["env"]["CE_EXIGIR_PRUEBA_REAL"] == "1"
    assert TRABAJO["timeout-minutes"] <= 30
