"""B-08: las reglas de capas se verifican automáticamente (``lint-imports``, configuración en ``pyproject.toml``).

Como en el bloque A todavía no hay módulos de negocio, la prueba SIEMBRA importaciones prohibidas en una copia
temporal del paquete y demuestra que la revisión falla; también demuestra que una copia correcta pasa (para
asegurar que el fallo se debe a la importación sembrada y no a otra cosa).
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from tests.conftest import RAIZ_BACKEND

PAQUETE = RAIZ_BACKEND / "src" / "control_entes"
COMANDO = [
    sys.executable,
    "-c",
    "from importlinter.cli import lint_imports_command; lint_imports_command()",
    "--no-cache",
]


def _revisar(raiz: Path) -> subprocess.CompletedProcess[str]:
    """Corre la revisión de capas con el ``pyproject.toml`` de ``raiz`` y el paquete de ``raiz/src``."""
    entorno = {**os.environ, "PYTHONPATH": str(raiz / "src"), "PYTHONIOENCODING": "utf-8"}
    return subprocess.run(COMANDO, cwd=raiz, env=entorno, capture_output=True, text=True, encoding="utf-8", check=False)


def _copia_con_modulo(tmp_path: Path, archivos: dict[str, str]) -> Path:
    """Copia el paquete real a ``tmp_path`` y agrega ``modules/demo`` con las capas y los archivos dados."""
    raiz = tmp_path / "copia"
    shutil.copytree(PAQUETE, raiz / "src" / "control_entes", ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copy(RAIZ_BACKEND / "pyproject.toml", raiz / "pyproject.toml")
    demo = raiz / "src" / "control_entes" / "modules" / "demo"
    for capa in ("api", "aplicacion", "dominio", "infraestructura"):
        (demo / capa).mkdir(parents=True)
        (demo / capa / "__init__.py").write_text("", encoding="utf-8")
    (demo / "__init__.py").write_text("", encoding="utf-8")
    for relativo, contenido in archivos.items():
        destino = raiz / "src" / "control_entes" / relativo
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(contenido, encoding="utf-8")
    return raiz


IMPORTA_DOMINIO = "from control_entes.modules.demo.dominio import regla\n\nX = regla.VALOR\n"
IMPORTA_INFRA = "from control_entes.modules.demo.infraestructura import repo\n\nX = repo\n"


def test_el_paquete_real_cumple_las_reglas() -> None:
    r = _revisar(RAIZ_BACKEND)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "0 broken" in r.stdout
    assert "BROKEN" not in r.stdout


def test_una_copia_con_importaciones_permitidas_pasa(tmp_path: Path) -> None:
    """Control: api -> aplicacion -> dominio <- infraestructura y core/shared sin tocar módulos."""
    raiz = _copia_con_modulo(
        tmp_path,
        {
            "modules/demo/dominio/regla.py": "VALOR = 1\n",
            "modules/demo/aplicacion/caso.py": IMPORTA_DOMINIO,
            "modules/demo/infraestructura/repo.py": IMPORTA_DOMINIO,
            "modules/demo/api/ruta.py": (
                "import fastapi\n"
                "from control_entes.modules.demo.aplicacion import caso\n"
                "from control_entes.modules.demo.infraestructura import repo\n\n"
                "X = (fastapi, caso, repo)\n"
            ),
        },
    )
    r = _revisar(raiz)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "0 broken" in r.stdout


PROHIBIDAS: list[tuple[str, dict[str, str], str]] = [
    (
        "dominio importa FastAPI",
        {"modules/demo/dominio/regla.py": "import fastapi\n\nX = fastapi\n"},
        "dominio y aplicacion no conocen la web ni la base",
    ),
    (
        "aplicacion importa el controlador de la base",
        {"modules/demo/aplicacion/caso.py": "import asyncpg\n\nX = asyncpg\n"},
        "dominio y aplicacion no conocen la web ni la base",
    ),
    (
        "dominio importa aplicacion (hacia arriba)",
        {
            "modules/demo/aplicacion/caso.py": "VALOR = 1\n",
            "modules/demo/dominio/regla.py": "from control_entes.modules.demo.aplicacion import caso\n\nX = caso\n",
        },
        "Capas de cada módulo",
    ),
    (
        "dominio importa infraestructura",
        {
            "modules/demo/infraestructura/repo.py": "VALOR = 1\n",
            "modules/demo/dominio/regla.py": IMPORTA_INFRA,
        },
        "Capas de cada módulo",
    ),
    (
        "aplicacion importa infraestructura (son hermanas)",
        {
            "modules/demo/infraestructura/repo.py": "VALOR = 1\n",
            "modules/demo/aplicacion/caso.py": IMPORTA_INFRA,
        },
        "Capas de cada módulo",
    ),
    (
        "infraestructura importa api",
        {
            "modules/demo/api/ruta.py": "VALOR = 1\n",
            "modules/demo/infraestructura/repo.py": "from control_entes.modules.demo.api import ruta\n\nX = ruta\n",
        },
        "Capas de cada módulo",
    ),
    (
        "dominio importa core",
        {"modules/demo/dominio/regla.py": "from control_entes.core import config\n\nX = config\n"},
        "dominio y shared no importan core",
    ),
    (
        "shared importa core",
        {"shared/tipos.py": "from control_entes.core import config\n\nX = config\n"},
        "dominio y shared no importan core",
    ),
    (
        "core importa un módulo de negocio",
        {"core/atajo.py": "from control_entes.modules.demo.dominio import regla\n\nX = regla\n"},
        "core y shared no importan los módulos de negocio",
    ),
]


@pytest.mark.parametrize(("caso", "archivos", "contrato_roto"), PROHIBIDAS, ids=[p[0] for p in PROHIBIDAS])
def test_una_importacion_prohibida_hace_fallar_la_revision(
    tmp_path: Path, caso: str, archivos: dict[str, str], contrato_roto: str
) -> None:
    archivos = {"modules/demo/dominio/regla.py": "VALOR = 1\n", **archivos}  # el dominio existe siempre
    r = _revisar(_copia_con_modulo(tmp_path, archivos))
    assert r.returncode != 0, f"{caso}: la revisión debió fallar\n{r.stdout}"
    assert "BROKEN" in r.stdout
    assert contrato_roto in r.stdout, r.stdout
    assert "1 broken" in r.stdout, r.stdout  # solo se rompe el contrato esperado
