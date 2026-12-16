"""Mide la memoria del backend DENTRO de la imagen (flujo ``backend.yml``, AD-44). No es una prueba: imprime cifras.

``python - servidor``: memoria de cada proceso del contenedor en marcha (PSS: lo compartido se reparte y la suma es
real). ``python - carga <filas> <letras>``: pico de memoria de UN proceso con la aplicación cargada que recibe una carga
del histórico de ese tamaño (solo leer y validar el cuerpo; sin la base). Se pasa por la entrada estándar: la imagen no
trae las pruebas.
"""

# ruff: noqa: T201
from __future__ import annotations

import os
import sys
from pathlib import Path

MIB = 1024 * 1024


def servidor() -> None:
    total = 0
    for carpeta in sorted(Path("/proc").glob("[0-9]*"), key=lambda p: int(p.name)):
        try:
            orden = (carpeta / "cmdline").read_bytes().replace(b"\0", b" ").decode().strip()
            resumen = (carpeta / "smaps_rollup").read_text()
        except OSError:
            continue  # terminó, o es del núcleo
        if int(carpeta.name) == os.getpid():
            continue  # este mismo
        kib = next(int(linea.split()[1]) for linea in resumen.splitlines() if linea.startswith("Pss:"))
        total += kib
        print(f"  proceso {carpeta.name}: {kib / 1024:.0f} MiB · {orden[:70]}")
    print(f"  TOTAL: {total / 1024:.0f} MiB")


def carga(filas: int, letras: int) -> None:
    import json
    import resource

    import control_entes.main  # noqa: F401 (lo mismo que tiene en memoria un proceso del servidor)
    from control_entes.modules.historico.api.rutas import CargaEntrada, FilaHistoricoEntrada

    def pico() -> float:
        return float(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss) / 1024  # type: ignore[attr-defined,unused-ignore]

    base = pico()
    print(f"  aplicación cargada: {base:.0f} MiB")
    fila: dict[str, object] = dict.fromkeys(FilaHistoricoEntrada.model_fields, "texto ficticio")
    fila |= dict.fromkeys(("fecha_recibo", "fecha_maxima", "fecha_respuesta"), "2026-12-01")
    fila |= dict.fromkeys(("termino_dias_habiles", "retraso_dias_habiles", "dias_habiles_responder", "fila_excel"), 5)
    fila |= {"vigencia": 2026, "asunto": "x" * letras}
    cuerpo = json.dumps({"vigencias": [2026], "archivos": ["a.xlsx"], "corte": "2026-12-01", "filas": [fila] * filas})
    entrada = CargaEntrada.model_validate(json.loads(cuerpo))
    print(f"  carga de {len(cuerpo) / MIB:.1f} MiB y {len(entrada.filas)} filas: pico de {pico():.0f} MiB")


if __name__ == "__main__":
    if sys.argv[1] == "servidor":
        servidor()
    else:
        carga(int(sys.argv[2]), int(sys.argv[3]))
