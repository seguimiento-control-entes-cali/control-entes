"""Exporta el contrato OpenAPI a ``backend/openapi.json`` (paso B-11).

Uso (desde ``backend/``)::

    uv run python -m control_entes.herramientas.openapi            # reescribe openapi.json
    uv run python -m control_entes.herramientas.openapi --revisar  # solo compara; sale con 1 si está desactualizado

El archivo se genera con una configuración fija (no lee el entorno), para que el resultado sea el mismo en cualquier
equipo y zona horaria. La prueba ``tests/contrato/test_openapi.py`` falla si se olvida regenerarlo.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from control_entes.core.config import Config
from control_entes.main import crear_app

RUTA_OPENAPI = Path(__file__).resolve().parents[3] / "openapi.json"


def config_de_referencia() -> Config:
    return Config(entorno="prueba", origenes_permitidos=())


def openapi_de_referencia() -> dict[str, Any]:
    return crear_app(config_de_referencia()).openapi()


def a_texto(contrato: dict[str, Any]) -> str:
    return json.dumps(contrato, indent=2, ensure_ascii=False, sort_keys=True) + "\n"


def main(argumentos: list[str] | None = None) -> int:
    revisar = "--revisar" in (sys.argv[1:] if argumentos is None else argumentos)
    nuevo = a_texto(openapi_de_referencia())
    if revisar:
        actual = RUTA_OPENAPI.read_text(encoding="utf-8") if RUTA_OPENAPI.exists() else ""
        if json.loads(actual or "null") == json.loads(nuevo):
            print("openapi.json está al día.")
            return 0
        print("openapi.json está desactualizado: ejecute  uv run python -m control_entes.herramientas.openapi")
        return 1
    RUTA_OPENAPI.write_text(nuevo, encoding="utf-8", newline="\n")
    print(f"Escrito {RUTA_OPENAPI}")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
