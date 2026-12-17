"""B-10 y B-12: el Dockerfile y el flujo de Actions cumplen lo prometido (revisión del texto; la construcción real
ocurre en GitHub Actions, no hay Docker en el equipo)."""

from __future__ import annotations

import re
from typing import Any, cast

import yaml

from control_entes import servidor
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


def test_todos_los_flujos_usan_la_version_de_uv_de_la_imagen() -> None:
    """AD-55: la misma versión de uv instala las dependencias en la imagen y en cada flujo de GitHub Actions."""
    de_la_imagen = re.findall(r"ghcr\.io/astral-sh/uv:(\d+\.\d+\.\d+)@sha256:", DOCKERFILE)
    assert len(de_la_imagen) == 1
    vistos = 0
    for ruta in sorted(RUTA_FLUJO.parent.glob("*.yml")):
        flujo = yaml.safe_load(ruta.read_text(encoding="utf-8"))
        for trabajo in flujo["jobs"].values():
            for paso in trabajo.get("steps", []):
                if "setup-uv@" in paso.get("uses", ""):
                    vistos += 1
                    version = paso.get("with", {}).get("version")
                    assert version == de_la_imagen[0], f"{ruta.name}: uv distinto al de la imagen"
    assert vistos >= 5  # si cambia la forma de instalar uv, esta prueba no debe quedar mirando nada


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
    assert _instrucciones("CMD") == ['["python", "-m", "control_entes.servidor"]']
    assert servidor.APLICACION == "control_entes.main:app_desde_entorno"
    assert _instrucciones("EXPOSE") == [str(servidor.PUERTO)]
    assert "uv sync --locked" in DOCKERFILE


def test_dockerfile_arranca_uvicorn_sin_la_cabecera_server() -> None:
    """AD-37: la cabecera «server: uvicorn» la agrega uvicorn (no la aplicación); se apaga en el arranque."""
    codigo = (RAIZ_BACKEND / "src" / "control_entes" / "servidor.py").read_text(encoding="utf-8")
    # con un proceso y con varios
    assert codigo.count("server_header=False,") == 2


def test_el_flujo_se_dispara_siempre_y_decide_con_el_trabajo_cambios() -> None:
    """AD-11: sin filtro `paths` (un flujo que no corre deja «Pending» a la comprobación obligatoria); quien decide si
    se corren las pruebas pesadas es el trabajo «cambios»."""
    assert set(DISPARADORES) == {"push", "pull_request"}
    for evento in ("push", "pull_request"):
        assert "paths" not in (DISPARADORES[evento] or {})
        assert "paths-ignore" not in (DISPARADORES[evento] or {})
    assert DISPARADORES["push"]["branches"] == ["main"]
    assert "pull_request_target" not in DISPARADORES
    trabajos = cast(dict[str, dict[str, Any]], FLUJO["jobs"])
    assert "cambios" in trabajos
    assert "node scripts/detectar-cambios-backend.mjs" in TEXTO_FLUJO
    for nombre in ("calidad", "contenedor"):
        assert "needs.cambios.outputs.backend == 'true'" in str(trabajos[nombre]["if"]), nombre


def test_la_puerta_corre_siempre_y_espera_a_todos_los_trabajos() -> None:
    """AD-11: «backend-puerta» es la única comprobación pensada para ser obligatoria en main."""
    trabajos = cast(dict[str, dict[str, Any]], FLUJO["jobs"])
    puerta = trabajos["backend-puerta"]
    assert puerta["name"] == "backend-puerta"
    assert puerta["if"] == "always()"
    assert set(puerta["needs"]) == {"cambios", "calidad", "contenedor", "publicar"}
    assert "permissions" not in puerta  # solo los permisos mínimos del flujo
    # ninguno de los demás trabajos se llama como la puerta
    assert [n for n in trabajos if n.startswith("backend")] == ["backend-puerta"]
    ordenes = "\n".join(str(paso.get("run", "")) for paso in puerta["steps"])
    assert 'test "$CAMBIOS" = "success"' in ordenes  # si no se pudo decidir, se cierra
    assert "exit 1" in ordenes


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
