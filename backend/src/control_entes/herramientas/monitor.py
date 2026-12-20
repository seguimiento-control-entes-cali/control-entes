"""Encender, apagar y ver los grupos del monitor (B-53).

Donde no hay consola (Render), se enciende con ``CE_MONITOR_ENCENDIDO_EL`` (core/monitor.py).

Uso, en el servidor y con la misma variable ``CE_MONITOR_DIRECTORIO`` del backend::

    python -m control_entes.herramientas.monitor estado
    python -m control_entes.herramientas.monitor encender lectura --motivo "informe del día 1 aprobado"
    python -m control_entes.herramientas.monitor apagar lectura --motivo "a pedido de la responsable"

No reinicia nada: el backend lo nota en cerca de 1 segundo. El motivo queda en el archivo y en el registro del servidor:
no escriba datos personales ni claves.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from control_entes.core import monitor_estado
from control_entes.core.config import GRUPOS_API, VAR_MONITOR_DIRECTORIO
from control_entes.core.monitor_estado import EstadoIlegible

LARGO_MOTIVO = 200


def _motivo(texto: str) -> str:
    limpio = " ".join(texto.split())
    if not limpio or len(limpio) > LARGO_MOTIVO or not limpio.isprintable():
        raise argparse.ArgumentTypeError(f"escriba el motivo, en una línea de hasta {LARGO_MOTIVO} caracteres")
    return limpio


def _linea(directorio: Path, grupo: str) -> str:
    try:
        e = monitor_estado.leer(directorio, grupo)
    except EstadoIlegible as exc:
        return f"{grupo}: APAGADO (archivo ilegible: {exc})"
    if e is None:
        return f"{grupo}: APAGADO (sin archivo: nadie lo ha encendido aquí, o no se pudo anotar el apagado)"
    return f"{grupo}: {e.estado.upper()} desde {e.momento} por {e.origen} ({e.motivo})"


def main(argumentos: list[str] | None = None) -> int:
    analizador = argparse.ArgumentParser(prog="monitor", description="Grupos del monitor del backend")
    ordenes = analizador.add_subparsers(dest="orden", required=True)
    ordenes.add_parser("estado")
    for orden in ("encender", "apagar"):
        p = ordenes.add_parser(orden)
        p.add_argument("grupo", choices=GRUPOS_API)
        p.add_argument("--motivo", required=True, type=_motivo)
    opciones = analizador.parse_args(argumentos)

    texto = os.environ.get(VAR_MONITOR_DIRECTORIO, "").strip()
    if not Path(texto).is_absolute():
        print(f"Falta la variable {VAR_MONITOR_DIRECTORIO}, con la misma ruta completa del backend.", file=sys.stderr)
        return 2
    directorio = Path(texto)
    try:
        monitor_estado.revisar_directorio(directorio)
        if opciones.orden == "encender":
            monitor_estado.encender(directorio, opciones.grupo, opciones.motivo)
        elif opciones.orden == "apagar":
            monitor_estado.apagar(directorio, opciones.grupo, opciones.motivo, "persona")
    except (EstadoIlegible, OSError) as exc:
        print(f"No se pudo: {exc}", file=sys.stderr)
        return 1
    for grupo in GRUPOS_API if opciones.orden == "estado" else (opciones.grupo,):
        print(_linea(directorio, grupo))
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
