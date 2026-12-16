"""B-53 y B-55 con servidores de verdad: dos procesos y reinicio, sin base ni Supabase.

Comprueba lo que una prueba en memoria no puede: que el apagado decidido por UN proceso lo respete el otro, en cuánto
tiempo, y que al reiniciar el servidor el grupo siga apagado.
"""

from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from control_entes.core import monitor_estado
from tests.conftest import RAIZ_BACKEND
from tests.servidor_monitor import RUTA_QUE_FALLA

GRUPOS = {"lectura": "completo", "planes": "completo"}


def _puerto_libre() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _pedir(base: str, ruta: str) -> tuple[int, Any]:
    """Cada pedido abre su conexión: la reparte el sistema entre los procesos."""
    try:
        with urllib.request.urlopen(base + ruta, timeout=10) as r:  # noqa: S310 (siempre http://127.0.0.1)
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def _anunciados(base: str) -> Any:
    return _pedir(base, "/api/v1/interruptor")[1]["grupos"]


@contextmanager
def _servidor(directorio: Path, registro: Path, procesos: int) -> Iterator[str]:
    puerto = _puerto_libre()
    base = f"http://127.0.0.1:{puerto}"
    entorno = {
        **os.environ,
        "CE_ENTORNO": "prueba",
        "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test",
        "CE_GRUPOS_API": ",".join(f"{g}:{m}" for g, m in GRUPOS.items()),
        "CE_MONITOR_MODO": "encendido",
        "CE_MONITOR_DIRECTORIO": str(directorio),
    }
    orden = [sys.executable, "-m", "uvicorn", "--factory", "tests.servidor_monitor:crear"]
    orden += ["--port", str(puerto), "--workers", str(procesos), "--no-access-log"]
    with registro.open("a", encoding="utf-8") as salida:
        proceso = subprocess.Popen(orden, cwd=RAIZ_BACKEND, env=entorno, stdout=salida, stderr=subprocess.STDOUT)
        try:
            limite = time.monotonic() + 60
            pids: set[int] = set()
            while len(pids) < procesos:
                assert time.monotonic() < limite, "no respondieron todos los procesos: " + registro.read_text("utf-8")
                try:
                    pids.add(_pedir(base, "/prueba/proceso")[1]["pid"])
                except OSError:
                    time.sleep(0.2)
            yield base
        finally:
            if sys.platform == "win32":  # terminate() mataría solo al principal y dejaría vivos los demás procesos
                subprocess.run(["taskkill", "/T", "/F", "/PID", str(proceso.pid)], capture_output=True)  # noqa: S607
            proceso.terminate()
            proceso.wait(30)


def test_dos_procesos_se_apagan_juntos_y_el_reinicio_no_reenciende(tmp_path: Path) -> None:
    directorio = tmp_path / "estado"
    directorio.mkdir()
    registro = tmp_path / "servidor.log"
    for grupo in GRUPOS:
        monitor_estado.encender(directorio, grupo, "prueba")

    with _servidor(directorio, registro, procesos=2) as base:
        assert _anunciados(base) == GRUPOS
        # Con 2 procesos y 5 errores de límite por proceso, al noveno alguno llegó a 5
        estados = [_pedir(base, RUTA_QUE_FALLA) for _ in range(9)]
        inicio = time.monotonic()
        assert {e for e, _ in estados} <= {500, 503}
        # «Visto» por los dos: 3 s seguidos sin que aparezca el grupo. Contar lecturas no basta: 20 seguidas las puede
        # atender el mismo proceso en un instante, antes de que el otro lea la carpeta (pasaba 1 de cada 6 veces)
        visto = inicio
        while time.monotonic() - visto < 3:
            assert time.monotonic() - inicio < 15, "un proceso siguió anunciando el grupo"
            if "planes" in _anunciados(base):
                visto = time.monotonic()
        print(f"\nB-55: los dos procesos dejaron de anunciar el grupo en {visto - inicio:.2f} s")  # noqa: T201 (medida de B-55)
        assert visto - inicio < 5
        assert _anunciados(base) == {"lectura": "completo"}  # el otro grupo sigue
        estado, cuerpo = _pedir(base, RUTA_QUE_FALLA)
        assert (estado, cuerpo["codigo"]) == (503, "red")

    with _servidor(directorio, registro, procesos=1) as base:
        assert _anunciados(base) == {"lectura": "completo"}
        monitor_estado.encender(directorio, "planes", "revisado por una persona")
        limite = time.monotonic() + 10
        while _anunciados(base) != GRUPOS:
            assert time.monotonic() < limite
            time.sleep(0.1)

    lineas = registro.read_text(encoding="utf-8", errors="replace")
    assert '"evento": "monitor_grupo_apagado"' in lineas
    assert '"motivo": "errores"' in lineas
