"""AD-44: el arranque con ``CE_PROCESOS`` (``control_entes/servidor.py``), con servidores de verdad, sin base."""

from __future__ import annotations

import os
import re
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest
import uvicorn

from control_entes import servidor
from control_entes.core.config import ErrorConfiguracion
from tests.conftest import RAIZ_BACKEND

MINIMO = {"CE_ENTORNO": "prueba", "CE_ORIGENES_PERMITIDOS": "https://app.ejemplo.test"}

# En Windows uvicorn detiene a sus procesos con CTRL+BREAK, que llega a toda la consola (y a las pruebas):
# cada servidor va en una consola propia, sin ventana. En Linux no cambia nada.
SIN_CONSOLA: int = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def _entorno(**variables: str) -> dict[str, str]:
    limpio = {k: v for k, v in os.environ.items() if not k.startswith("CE_")}
    return {**limpio, "PYTHONIOENCODING": "utf-8", **variables}


def _puerto_libre() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _orden(puerto: int) -> list[str]:
    return [sys.executable, "-m", "control_entes.servidor", "--host", "127.0.0.1", "--port", str(puerto)]


@pytest.mark.parametrize(("texto", "procesos"), [(None, 1), ("", 1), ("  ", 1), ("1", 1), (" 2 ", 2), ("8", 8)])
def test_numero_de_procesos(texto: str | None, procesos: int) -> None:
    env = dict(MINIMO) if texto is None else {**MINIMO, "CE_PROCESOS": texto}
    assert servidor.validar(env) == procesos
    # WEB_CONCURRENCY (la que leería uvicorn) no cambia nada
    assert servidor.validar({**env, "WEB_CONCURRENCY": "5"}) == procesos


@pytest.mark.parametrize("texto", ["0", "9", "-1", "2.0", "dos", "²", "1e1"])
def test_un_numero_no_valido_no_arranca(texto: str) -> None:
    with pytest.raises(ErrorConfiguracion) as exc:
        servidor.validar({**MINIMO, "CE_PROCESOS": texto})
    assert exc.value.problemas == ["CE_PROCESOS debe ser un número entero entre 1 y 8"]


def test_la_variable_esta_en_env_example_con_su_valor_por_defecto() -> None:
    texto = (RAIZ_BACKEND / ".env.example").read_text(encoding="utf-8")
    assert f"# {servidor.VAR_PROCESOS}={servidor.PROCESOS_POR_DEFECTO}\n" in texto


def test_los_problemas_salen_juntos_y_con_codigo_2_aunque_haya_varios_procesos() -> None:
    """Con «uvicorn --workers 2» un error de configuración no termina: el supervisor repone los procesos sin fin."""
    orden = [sys.executable, "-m", "control_entes.servidor"]
    env = _entorno(CE_PROCESOS="2", CE_ORIGENES_PERMITIDOS="*")
    r = subprocess.run(
        orden,
        cwd=RAIZ_BACKEND,
        env=env,
        capture_output=True,
        encoding="utf-8",
        creationflags=SIN_CONSOLA,
        timeout=60,
        check=False,
    )
    assert r.returncode == 2
    assert "Falta la variable CE_ENTORNO" in r.stderr
    assert "no admite comodines" in r.stderr
    env = _entorno(**MINIMO, CE_PROCESOS="muchos")
    r = subprocess.run(
        orden,
        cwd=RAIZ_BACKEND,
        env=env,
        capture_output=True,
        encoding="utf-8",
        creationflags=SIN_CONSOLA,
        timeout=60,
        check=False,
    )
    assert (r.returncode, "CE_PROCESOS debe ser" in r.stderr, "muchos" in r.stderr) == (2, True, False)


@pytest.mark.parametrize("procesos", [1, 2])
def test_atienden_tantos_procesos_como_se_piden(tmp_path: Path, procesos: int) -> None:
    puerto, registro = _puerto_libre(), tmp_path / "registro.txt"
    with registro.open("w", encoding="utf-8") as salida:
        p = subprocess.Popen(
            _orden(puerto),
            cwd=RAIZ_BACKEND,
            env=_entorno(**MINIMO, CE_PROCESOS=str(procesos)),
            stdout=salida,
            stderr=subprocess.STDOUT,
            creationflags=SIN_CONSOLA,
        )
        try:
            limite = time.monotonic() + 60
            listos: set[str] = set()
            while len(listos) < procesos:
                assert time.monotonic() < limite, registro.read_text("utf-8")
                assert p.poll() is None, registro.read_text("utf-8")
                texto = registro.read_text("utf-8")
                listos = set(re.findall(r"Started server process \[(\d+)\]", texto))
                if texto.count("Application startup complete") < procesos:
                    listos = set()
                time.sleep(0.2)
            with urllib.request.urlopen(f"http://127.0.0.1:{puerto}/salud", timeout=10) as r:
                assert r.status == 200
                assert r.headers.get("server") is None  # AD-37
            assert len(listos) == procesos
            assert ("Started parent process" in registro.read_text("utf-8")) == (procesos > 1)
        finally:
            if sys.platform == "win32":  # terminate() dejaría vivos los demás procesos
                subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True, check=False)  # noqa: S607
            p.terminate()
            p.wait(30)


@pytest.mark.parametrize("procesos", [1, 2])
def test_si_la_base_no_responde_no_queda_un_servidor_vivo_sin_atender(procesos: int) -> None:
    """Con CE_BD_URL y sin base, sale con código 3; con varios procesos uvicorn saldría con 0, como si nada."""
    env = _entorno(
        **MINIMO, CE_PROCESOS=str(procesos), CE_BD_URL=f"postgresql://ce_app:ficticia@127.0.0.1:{_puerto_libre()}/nada"
    )
    orden = _orden(_puerto_libre())
    r = subprocess.run(
        orden,
        cwd=RAIZ_BACKEND,
        env=env,
        capture_output=True,
        encoding="utf-8",
        creationflags=SIN_CONSOLA,
        timeout=120,
        check=False,
    )
    assert r.returncode == 3, r.stderr
    assert "ficticia" not in r.stderr + r.stdout


def test_si_la_aplicacion_no_se_puede_construir_no_se_repone_sin_fin(tmp_path: Path) -> None:
    """Un fallo al construir la aplicación sale con 1 o 2, y uvicorn repondría ese proceso sin fin."""
    (tmp_path / "jwt").mkdir()
    (tmp_path / "jwt" / "__init__.py").write_text("raise ImportError('imagen rota')", encoding="utf-8")
    env = _entorno(
        **MINIMO, CE_PROCESOS="2", CE_AUTH_MODO="jwks", CE_SUPABASE_URL="https://abcdefghijklmnopqrst.supabase.co"
    )
    env["PYTHONPATH"] = os.pathsep.join(filter(None, [str(tmp_path), env.get("PYTHONPATH", "")]))
    orden = _orden(_puerto_libre())
    r = subprocess.run(
        orden,
        cwd=RAIZ_BACKEND,
        env=env,
        capture_output=True,
        encoding="utf-8",
        creationflags=SIN_CONSOLA,
        timeout=120,
        check=False,
    )
    assert r.returncode == 3, r.stderr
    assert "necesita la biblioteca PyJWT" in r.stderr


def test_un_proceso_que_muere_se_repone_y_el_servidor_sigue_atendiendo(tmp_path: Path) -> None:
    puerto, registro = _puerto_libre(), tmp_path / "registro.txt"

    def procesos_listos(cuantos: int) -> list[int]:
        limite = time.monotonic() + 90
        while True:
            texto = registro.read_text("utf-8")
            assert p.poll() is None, texto
            if texto.count("Application startup complete") >= cuantos:
                return [int(n) for n in re.findall(r"Started server process \[(\d+)\]", texto)]
            assert time.monotonic() < limite, texto
            time.sleep(0.2)

    with registro.open("w", encoding="utf-8") as salida:
        p = subprocess.Popen(
            _orden(puerto),
            cwd=RAIZ_BACKEND,
            env=_entorno(**MINIMO, CE_PROCESOS="2"),
            stdout=salida,
            stderr=subprocess.STDOUT,
            creationflags=SIN_CONSOLA,
        )
        try:
            primero = procesos_listos(2)[0]
            os.kill(primero, 9)  # como si se quedara sin memoria
            assert len(set(procesos_listos(3))) == 3
            for _ in range(10):
                with urllib.request.urlopen(f"http://127.0.0.1:{puerto}/salud", timeout=10) as r:
                    assert r.status == 200
        finally:
            if sys.platform == "win32":
                subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True, check=False)  # noqa: S607
            p.terminate()
            p.wait(30)


@pytest.mark.parametrize("confianza", ["*", "10.0.0.1, *", "0.0.0.0/0", "::/0"])
def test_nadie_inventa_su_direccion_aunque_el_entorno_confie_en_todos(
    monkeypatch: pytest.MonkeyPatch, confianza: str
) -> None:
    """H-12: con ``*`` uvicorn toma la primera dirección de X-Forwarded-For, la que escribe el cliente."""
    recibido: dict[str, object] = {}
    monkeypatch.setattr(uvicorn, "run", lambda _app, **opciones: recibido.update(opciones))
    monkeypatch.setenv("FORWARDED_ALLOW_IPS", confianza)
    assert servidor.servir(1, host="127.0.0.1", puerto=1) == 0
    assert recibido["forwarded_allow_ips"] == "127.0.0.1,::1"


def test_la_direccion_de_un_proxy_propio_se_respeta(monkeypatch: pytest.MonkeyPatch) -> None:
    for valor in ("", "10.0.0.1", "172.17.0.0/16"):
        assert servidor.confianza_de_uvicorn({"FORWARDED_ALLOW_IPS": valor}) is None  # la lee uvicorn, como siempre
    assert servidor.confianza_de_uvicorn({}) is None
