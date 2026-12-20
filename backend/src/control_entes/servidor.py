"""Arranque del servidor con el número de procesos que diga ``CE_PROCESOS`` (hallazgo AD-44)::

    python -m control_entes.servidor [--host 127.0.0.1] [--port 8000]

Es lo que ejecuta la imagen (``backend/Dockerfile``), que escucha en todas las direcciones del contenedor; instalado
sin contenedor detrás de un proxy, use ``--host 127.0.0.1``. Por defecto, UN proceso: cuándo subirlo
a 2, con cuánta memoria y cuántas conexiones, en ``docs/backend/INSTALACION_SERVIDOR.md`` §4.1.

Por qué no basta ``uvicorn --workers``: con varios procesos, uvicorn repone al que muere. Un error de configuración
termina el proceso con código 2 y lo repondría sin fin, con el contenedor «vivo» y sin atender a nadie. Por eso la
configuración se revisa aquí, antes de crear ningún proceso, y si alguno no logra arrancar (por ejemplo, la base no
acepta la conexión) el servidor entero termina con código 3, igual que con un solo proceso. Lo mismo si la aplicación
no se puede ni construir (``app_de_un_proceso``): uvicorn solo se detiene con el código 3 y repondría sin fin cualquier
otro. Quien reinicia el servidor es el contenedor (``--restart``) o el servicio que lo aloja. Aquí no se importa
``main``: el proceso principal de ``CE_PROCESOS`` > 1 solo vigila y no debe cargar la aplicación en memoria.
"""

from __future__ import annotations

import argparse
import os
import sys
import traceback
from collections.abc import Mapping, Sequence
from typing import TYPE_CHECKING, Final

import uvicorn
from uvicorn.config import STARTUP_FAILURE
from uvicorn.supervisors import Multiprocess

from control_entes.core.auth_config import ConfigAuth
from control_entes.core.config import Config, ErrorConfiguracion

if TYPE_CHECKING:
    from fastapi import FastAPI

VAR_PROCESOS: Final = "CE_PROCESOS"
PROCESOS_POR_DEFECTO: Final = 1
PROCESOS_MAXIMO: Final = 8
APLICACION: Final = "control_entes.main:app_desde_entorno"
APLICACION_VARIOS: Final = "control_entes.servidor:app_de_un_proceso"
PUERTO: Final = 8000
# Con varios procesos, uvicorn mata al que no responda un latido en 5 s. El latido va en un hilo aparte, pero convertir
# un cuerpo grande (la carga del histórico admite 48,8 MB) puede ocupar el proceso más que eso con media CPU.
SEGUNDOS_SIN_LATIDO: Final = 60
# La lee uvicorn: a quién le cree la cabecera X-Forwarded-For
VAR_PROXIES_UVICORN: Final = "FORWARDED_ALLOW_IPS"
SOLO_ESTE_EQUIPO: Final = "127.0.0.1,::1"


def leer_procesos(env: Mapping[str, str]) -> int:
    """Entero de 1 a 8; ausente o vacía = 1. Manda sobre ``WEB_CONCURRENCY``, que uvicorn leería sin avisar."""
    texto = env.get(VAR_PROCESOS, "").strip()
    if not texto:
        return PROCESOS_POR_DEFECTO
    if texto.isascii() and texto.isdigit() and 1 <= int(texto) <= PROCESOS_MAXIMO:
        return int(texto)
    raise ErrorConfiguracion([f"{VAR_PROCESOS} debe ser un número entero entre 1 y {PROCESOS_MAXIMO}"])


def validar(env: Mapping[str, str]) -> int:
    """Revisa toda la configuración y devuelve el número de procesos; junta los problemas de las dos partes."""
    problemas: list[str] = []
    procesos = PROCESOS_POR_DEFECTO
    try:
        procesos = leer_procesos(env)
    except ErrorConfiguracion as exc:
        problemas.extend(exc.problemas)
    try:
        ConfigAuth.desde_entorno(env, Config.desde_entorno(env))
    except ErrorConfiguracion as exc:
        problemas.extend(exc.problemas)
    if problemas:
        raise ErrorConfiguracion(problemas)
    return procesos


def confianza_de_uvicorn(env: Mapping[str, str]) -> str | None:
    """H-12: con ``*`` (o una red que lo abarca todo) uvicorn toma la PRIMERA dirección de ``X-Forwarded-For``, la que
    escribe el propio cliente: cualquiera inventaría la suya aunque ``CE_PROXIES_CONFIABLES`` sea 0. Algunos servicios
    ponen ese ``*`` solos, así que no se usa, en vez de impedir el arranque. ``None`` = lo que uvicorn hace siempre."""
    partes = [p.strip() for p in env.get(VAR_PROXIES_UVICORN, "").split(",")]
    if any(p == "*" or p.endswith("/0") for p in partes):
        return SOLO_ESTE_EQUIPO
    return None


def app_de_un_proceso() -> FastAPI:
    """La misma aplicación, para cada proceso de ``CE_PROCESOS`` > 1: si no se puede construir, sale con código 3."""
    try:
        from control_entes.main import app_desde_entorno

        return app_desde_entorno()
    except SystemExit:  # ya explicó el problema
        raise SystemExit(STARTUP_FAILURE) from None
    except Exception:
        traceback.print_exc()
        raise SystemExit(STARTUP_FAILURE) from None


def servir(procesos: int, *, host: str, puerto: int) -> int:
    """Atiende hasta que lo detengan. Devuelve el código de salida: 0, o 3 si un proceso no logró arrancar."""
    confianza = confianza_de_uvicorn(os.environ)
    if confianza is not None:
        sys.stderr.write(f"{VAR_PROXIES_UVICORN} confía en cualquiera: no se tiene en cuenta\n")
    # server_header=False (AD-37): uvicorn no envía «server: uvicorn»
    if procesos == 1:  # lo mismo que la orden uvicorn de siempre; si no logra arrancar, sale con código 3
        uvicorn.run(
            APLICACION,
            factory=True,
            host=host,
            port=puerto,
            server_header=False,
            workers=1,
            forwarded_allow_ips=confianza,
        )
        return 0
    config = uvicorn.Config(
        APLICACION_VARIOS,
        factory=True,
        host=host,
        port=puerto,
        server_header=False,
        workers=procesos,
        forwarded_allow_ips=confianza,
        timeout_worker_healthcheck=SEGUNDOS_SIN_LATIDO,
    )
    supervisor = Multiprocess(config, sockets=[config.bind_socket()])
    supervisor.run()
    return STARTUP_FAILURE if any(p.exitcode == STARTUP_FAILURE for p in supervisor.processes) else 0


def principal(argumentos: Sequence[str] = ()) -> int:
    lector = argparse.ArgumentParser(prog="python -m control_entes.servidor")
    lector.add_argument("--host", default="0.0.0.0")  # noqa: S104 (contenedor)
    lector.add_argument("--port", type=int, default=PUERTO)
    opciones = lector.parse_args(argumentos)  # una opción desconocida sale con código 2
    try:
        procesos = validar(os.environ)
    except ErrorConfiguracion as exc:
        sys.stderr.write("No se pudo iniciar el backend. Corrija la configuración:\n")
        sys.stderr.writelines(f"  - {problema}\n" for problema in exc.problemas)
        return 2
    return servir(procesos, host=opciones.host, puerto=opciones.port)


if __name__ == "__main__":
    sys.exit(principal(sys.argv[1:]))
