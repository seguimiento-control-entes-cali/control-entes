"""B-10 y B-12: el Dockerfile y el flujo de Actions cumplen lo prometido (revisión del texto; la construcción real
ocurre en GitHub Actions, no hay Docker en el equipo)."""

from __future__ import annotations

import re
from typing import Any, cast

import yaml

from tests.conftest import RAIZ_BACKEND, RAIZ_REPOSITORIO

DOCKERFILE = (RAIZ_BACKEND / "Dockerfile").read_text(encoding="utf-8")
RUTA_FLUJO = RAIZ_REPOSITORIO / ".github" / "workflows" / "backend.yml"
TEXTO_FLUJO = RUTA_FLUJO.read_text(encoding="utf-8")
FLUJO = cast(dict[Any, Any], yaml.safe_load(TEXTO_FLUJO))
DISPARADORES = cast(dict[str, Any], FLUJO.get("on", FLUJO.get(True)))  # PyYAML lee la clave «on» como True


def _instrucciones(nombre: str) -> list[str]:
    return [m.group(1) for m in re.finditer(rf"^{nombre}\s+(.+)$", DOCKERFILE, re.MULTILINE)]


def test_dockerfile_usa_python_3_12_slim_y_usuario_no_root() -> None:
    for base in _instrucciones("FROM"):
        assert base.startswith(("python:3.12", "ghcr.io/astral-sh/uv:")), base
    ultimo_usuario = _instrucciones("USER")[-1]
    assert ultimo_usuario not in {"root", "0", "0:0"}
    assert "useradd --system" in DOCKERFILE


def test_las_imagenes_base_estan_fijadas_por_digest() -> None:
    """B-17: cada FROM lleva su resumen criptográfico (sha256 de 64 hex), no solo la etiqueta."""
    bases = _instrucciones("FROM")
    assert len(bases) == 3
    for base in bases:
        assert re.search(r"@sha256:[0-9a-f]{64}( AS \w+)?$", base), f"{base} no está fijada por digest"


def test_dockerfile_no_trae_claves_ni_archivos_de_entorno() -> None:
    assert not re.search(
        r"^\s*(ENV|ARG)\s+\S*(KEY|SECRET|PASSWORD|TOKEN|CLAVE)", DOCKERFILE, re.MULTILINE | re.IGNORECASE
    )
    assert "service_role" not in DOCKERFILE
    assert not re.search(r"COPY\s+.*\.env", DOCKERFILE)
    ignorados = (RAIZ_BACKEND / ".dockerignore").read_text(encoding="utf-8")
    assert ".env" in ignorados
    assert ".venv/" in ignorados


def test_dockerfile_arranca_la_fabrica_de_uvicorn_y_usa_el_lock() -> None:
    assert "uvicorn" in DOCKERFILE
    assert "control_entes.main:app_desde_entorno" in DOCKERFILE
    assert "--factory" in DOCKERFILE
    assert "uv sync --locked" in DOCKERFILE


def test_el_flujo_solo_corre_con_cambios_en_backend() -> None:
    for evento in ("push", "pull_request"):
        assert set(DISPARADORES[evento]["paths"]) == {"backend/**", ".github/workflows/backend.yml"}
    assert "pull_request_target" not in DISPARADORES


def test_permisos_minimos_y_solo_publicar_escribe_paquetes() -> None:
    assert FLUJO["permissions"] == {"contents": "read"}
    trabajos = cast(dict[str, dict[str, Any]], FLUJO["jobs"])
    con_escritura = [n for n, t in trabajos.items() if "packages" in t.get("permissions", {})]
    assert con_escritura == ["publicar"]
    assert trabajos["publicar"]["permissions"] == {"contents": "read", "packages": "write"}
    assert TEXTO_FLUJO.count("packages: write") == 1


def test_publicar_solo_en_push_a_main() -> None:
    condicion = cast(str, FLUJO["jobs"]["publicar"]["if"])
    assert "github.event_name == 'push'" in condicion
    assert "github.ref == 'refs/heads/main'" in condicion
    # las construcciones de los demás trabajos nunca publican
    for linea in TEXTO_FLUJO.split("jobs:", 1)[1].split("publicar:", 1)[0].splitlines():
        assert "push: true" not in linea


def test_sin_secretos_propios_solo_el_token_del_flujo() -> None:
    usados = set(re.findall(r"secrets\.([A-Za-z0-9_]+)", TEXTO_FLUJO))
    assert usados == {"GITHUB_TOKEN"}


def test_las_etiquetas_son_por_commit_y_latest() -> None:
    etiquetas = cast(str, FLUJO["jobs"]["publicar"]["steps"][3]["with"]["tags"])
    assert "type=sha" in etiquetas
    assert "type=raw,value=latest" in etiquetas


def test_las_pruebas_corren_en_utc_y_bogota() -> None:
    assert FLUJO["jobs"]["calidad"]["strategy"]["matrix"]["tz"] == ["UTC", "America/Bogota"]


def test_las_acciones_externas_estan_fijadas_a_una_version() -> None:
    for uso in re.findall(r"uses:\s*(\S+)", TEXTO_FLUJO):
        assert re.search(r"@(v\d+|[0-9a-f]{40})$", uso), f"{uso} no tiene versión fijada"


def test_el_flujo_levanta_postgresql_17_fijado_y_exige_las_pruebas_de_integracion() -> None:
    """B-21: en Actions las pruebas de integración corren (con PostgreSQL de servicio) y no se pueden omitir."""
    calidad = cast(dict[str, Any], FLUJO["jobs"]["calidad"])
    imagen = cast(str, calidad["services"]["postgres"]["image"])
    assert re.fullmatch(r"postgres:17\.\d+@sha256:[0-9a-f]{64}", imagen), imagen  # versión exacta Y huella
    env = cast(dict[str, str], calidad["env"])
    assert env["CE_EXIGIR_BD"] == "1"
    assert env["CE_PG_ADMIN_URL"].startswith("postgresql://postgres:")
    assert "localhost:5432" in env["CE_PG_ADMIN_URL"]
    assert "secrets." not in env["CE_PG_ADMIN_URL"]  # contraseña de un contenedor desechable, no un secreto
