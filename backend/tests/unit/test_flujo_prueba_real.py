"""B-41/B-43: el flujo ``.github/workflows/backend-prueba-real.yml`` cumple lo prometido (revisión del texto; la
ejecución real la lanza Erika a mano en Actions)."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
from typing import Any, cast

import pytest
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


def test_oculta_la_contrasena_sola_antes_de_todo_y_pytest_no_imprime_argumentos() -> None:
    """Validación del 7-dic-2026: GitHub solo oculta el valor COMPLETO del secreto; con el formato largo, pytest imprime
    los argumentos de las funciones del recorrido del error (p. ej. password='…' de asyncpg)."""
    i_guarda = next(i for i, p in enumerate(PASOS) if "NO es producción" in p.get("name", ""))
    assert all("uses" not in p or "checkout" in p["uses"] for p in PASOS[:i_guarda])
    guarda = PASOS[i_guarda]["run"]
    assert guarda.index('echo "::add-mask::$clave"') < guarda.index("shopt -s nocasematch")
    assert 'echo "::add-mask::$clave_decodificada"' in guarda
    paso = next(p for p in PASOS if p.get("name", "").startswith("Pruebas reales"))
    assert re.search(r"--tb=(short|line|native|no)\b", paso["run"])
    assert "--showlocals" not in paso["run"]
    assert " -l" not in paso["run"]


def test_corre_solo_las_pruebas_reales_y_las_exige() -> None:
    paso = next(p for p in PASOS if p.get("name", "").startswith("Pruebas reales"))
    assert "tests/prueba_real -m prueba_real" in paso["run"]
    assert paso["env"]["CE_EXIGIR_PRUEBA_REAL"] == "1"
    assert TRABAJO["timeout-minutes"] <= 30


@pytest.mark.skipif(
    os.name == "nt" or shutil.which("bash") is None, reason="se ejecuta con bash (GitHub Actions, Linux)"
)
@pytest.mark.parametrize(
    ("url", "salida", "debe_decir"),
    [
        (
            f"postgresql://ce_app.{REF_PRUEBA}:ab%40cd@aws-0.pooler.supabase.com:6543/postgres?sslmode=require",
            0,
            ["::add-mask::ab%40cd", "::add-mask::ab@cd", "es de control-entes-prueba"],
        ),
        (
            f"postgresql://ce_app.{REF_PRODUCCION.upper()}:k@aws-0.pooler.supabase.com:6543/postgres",
            1,
            ["::add-mask::k", "PRODUCCI"],
        ),
        ("postgresql://ce_app.otro:k@h:6543/postgres", 1, ["no es la de control-entes-prueba"]),
        ("", 1, ["Falta el secreto"]),
    ],
)
def test_la_guarda_del_flujo_ejecutada_con_bash(url: str, salida: int, debe_decir: list[str]) -> None:
    guarda = next(p for p in PASOS if "NO es producción" in p.get("name", ""))["run"]
    bash = shutil.which("bash")
    assert bash is not None
    r = subprocess.run(  # el guion es el del propio flujo del repositorio, sin entrada externa
        [bash, "-e", "-c", guarda],
        env={"PATH": os.environ["PATH"], VAR_URL: url},
        capture_output=True,
        text=True,
        check=False,
        timeout=30,
    )
    assert r.returncode == salida, r.stdout + r.stderr
    for texto in debe_decir:
        assert texto in r.stdout
