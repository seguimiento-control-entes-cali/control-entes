"""B-51: arma el entorno desechable y corre la comparación de los dos caminos de la 3.0.

``python -m tests.paridad.ejecutar --salida paridad.json --resumen-md resumen.md``

Necesita un PostgreSQL LOCAL (``CE_PG_ADMIN_URL``), Docker (PostgREST y Storage, imágenes fijadas por huella) y Node con
``frontend/node_modules``. Pensado para GitHub Actions (``.github/workflows/backend-paridad.yml``). Código de salida: 0
solo si no hay diferencias fuera de lo escrito en ``docs/backend/B51_PARIDAD.md``.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import hmac
import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from base64 import urlsafe_b64encode
from pathlib import Path
from typing import Any, Final
from urllib.parse import urlsplit

from tests.ayudas_auth import ParDeClaves, par_ec
from tests.carga.guardas import CargaNoPermitida, validar_entorno
from tests.carga.sesiones import ServidorJwks
from tests.paridad.bases import CLAVE_SERVICIOS, Gemelas, Testigo, crear_molde, igualar_secuencias, llenar
from tests.paridad.pasarela import Pasarela
from tests.paridad.servidor_api import CLAVE_PUBLICABLE_FICTICIA

# Las versiones que Supabase publica juntas en su instalación propia (docker/docker-compose.yml de supabase/supabase,
# leído el 16-dic-2026). Las que corre el proyecto de la Alcaldía: por verificar.
IMAGEN_POSTGREST: Final = (
    "postgrest/postgrest:v14.18@sha256:c7cd7e265a85b05248abf53f4473fcec7e327c282d0bd0cf60f1551996d09fcf"
)
IMAGEN_STORAGE: Final = (
    "supabase/storage-api:v1.98.7@sha256:4d72e2a446855a8c5e9c91b5772b39a28e9f492ef032bb30f2bb9e9749efca6f"
)
PROYECTO_FICTICIO: Final = "https://abcdefghijklmnopqrst.supabase.co"
EMISOR: Final = PROYECTO_FICTICIO + "/auth/v1"
BACKEND: Final = Path(__file__).resolve().parents[2]
FRONTEND: Final = BACKEND.parent / "frontend"

# Perfil de sesión → (cuenta, nivel del segundo factor)
SESIONES: Final[dict[str, tuple[str, str]]] = {
    "admin": ("admin", "aal2"),
    "admin2": ("admin2", "aal2"),
    "admin3": ("admin3", "aal2"),
    "admin_aal1": ("admin", "aal1"),
    "alcalde": ("alcalde", "aal2"),
    "alcalde_aal1": ("alcalde", "aal1"),
    "ci": ("ci", "aal2"),
    "ci2": ("ci2", "aal2"),
    "secA": ("secA", "aal1"),
    "enlA": ("enlA", "aal1"),
    "secB": ("secB", "aal1"),
    "enlB": ("enlB", "aal1"),
    "sinDep": ("sinDep", "aal1"),
    "inactivo": ("inactivo", "aal1"),
}


class Docker:
    """Contenedores de la prueba en la red del runner (``--network host``); se borran al terminar."""

    def __init__(self) -> None:
        self._nombres: list[str] = []

    def arrancar(self, nombre: str, imagen: str, env: dict[str, str]) -> None:
        completo = f"paridad-{nombre}-{secrets.token_hex(3)}"
        orden = ["docker", "run", "-d", "--network", "host", "--name", completo]
        for k in env:
            orden += ["-e", k]  # el valor va por el entorno, no por la línea de órdenes
        subprocess.run([*orden, imagen], check=True, env={**os.environ, **env}, stdout=subprocess.DEVNULL)
        self._nombres.append(completo)

    def parar_ultimo(self) -> None:
        subprocess.run(["docker", "rm", "-f", "-v", self._nombres.pop()], check=False, stdout=subprocess.DEVNULL)

    def registros(self) -> str:
        partes = []
        for n in self._nombres:
            r = subprocess.run(["docker", "logs", "--tail", "40", n], check=False, capture_output=True, text=True)
            partes.append(f"--- {n}\n{r.stdout}{r.stderr}")
        return "\n".join(partes)

    def cerrar(self) -> None:
        while self._nombres:
            self.parar_ultimo()


def esperar(url: str, que: str, segundos: float = 90) -> None:
    fin = time.monotonic() + segundos
    ultimo = ""
    while time.monotonic() < fin:
        try:
            with urllib.request.urlopen(url, timeout=3) as r:  # siempre 127.0.0.1
                if r.status == 200:
                    return
        except (urllib.error.URLError, OSError) as exc:
            ultimo = str(exc)
        time.sleep(0.5)
    raise RuntimeError(f"{que} no respondió en {segundos:.0f} s: {ultimo}")


def _b64(datos: bytes) -> str:
    return urlsafe_b64encode(datos).rstrip(b"=").decode()


def jwt_hs256(secreto: str, rol: str) -> str:
    """Las ``ANON_KEY`` y ``SERVICE_KEY`` que Storage pide para arrancar (la comparación no las usa)."""
    cabeza = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    cuerpo = _b64(json.dumps({"role": rol, "exp": int(time.time()) + 7200}).encode())
    firma = hmac.new(secreto.encode(), f"{cabeza}.{cuerpo}".encode(), hashlib.sha256).digest()
    return f"{cabeza}.{cuerpo}.{_b64(firma)}"


def env_storage(g: Gemelas, base: str, puerto: int, jwks: str) -> dict[str, str]:
    secreto = secrets.token_hex(32)  # aleatorio, muere con el contenedor
    return {
        "SERVER_PORT": str(puerto),
        "SERVER_ADMIN_PORT": str(puerto + 50),
        "DATABASE_URL": g.url(base),
        "DB_INSTALL_ROLES": "true",
        "DB_SUPER_USER": "postgres",
        "AUTH_JWT_SECRET": secreto,
        "JWT_JWKS": jwks,
        "ANON_KEY": jwt_hs256(secreto, "anon"),
        "SERVICE_KEY": jwt_hs256(secreto, "service_role"),
        "STORAGE_BACKEND": "file",
        "FILE_STORAGE_BACKEND_PATH": "/var/lib/storage",
        "GLOBAL_S3_BUCKET": "paridad",
        "REGION": "local",
        "TENANT_ID": "paridad",
        "FILE_SIZE_LIMIT": "52428800",
        "ENABLE_IMAGE_TRANSFORMATION": "false",
        "LOG_LEVEL": "warn",
    }


def env_postgrest(g: Gemelas, puerto: int, jwks: str) -> dict[str, str]:
    d = urlsplit(g.servidor)
    return {
        "PGRST_DB_URI": f"postgres://authenticator:{CLAVE_SERVICIOS}@{d.hostname}:{d.port or 5432}/{g.a}",
        "PGRST_DB_SCHEMAS": "public",
        "PGRST_DB_EXTRA_SEARCH_PATH": "public,extensions",
        "PGRST_DB_ANON_ROLE": "anon",
        "PGRST_DB_MAX_ROWS": "1000",  # el tope por defecto de un proyecto de Supabase
        "PGRST_SERVER_PORT": str(puerto),
        "PGRST_ADMIN_SERVER_PORT": str(puerto + 50),
        "PGRST_JWT_SECRET": jwks,
        "PGRST_LOG_LEVEL": "error",
    }


def token(par: ParDeClaves, sub: str, correo: str, aal: str) -> str:
    """Los claims de un token de Supabase Auth (los mismos de ``tests/carga/sesiones.py``) más el correo."""
    ahora = int(time.time())
    return par.firmar(
        {
            "iss": EMISOR,
            "aud": "authenticated",
            "role": "authenticated",
            "sub": sub,
            "email": correo,
            "aal": aal,
            "session_id": "00000000-0000-4000-8000-00000000aaaa",
            "iat": ahora,
            "exp": ahora + 5400,
            "is_anonymous": False,
        }
    )


class Control:
    """Bucle propio (hilo aparte) con los dos testigos; la pasarela directa lo llama por ``/_paridad/*``."""

    def __init__(self, g: Gemelas) -> None:
        self._bucle = asyncio.new_event_loop()
        threading.Thread(target=self._bucle.run_forever, daemon=True).start()
        self._a, self._b = Testigo(g.url(g.a)), Testigo(g.url(g.b))
        self.pasarelas: tuple[Pasarela, Pasarela] | None = None
        self._correr(self._abrir())

    def _correr(self, c: Any) -> Any:
        return asyncio.run_coroutine_threadsafe(c, self._bucle).result(120)

    async def _abrir(self) -> None:
        await self._a.abrir()
        await self._b.abrir()

    async def _cerrar(self) -> None:
        await self._a.cerrar()
        await self._b.cerrar()

    async def _efecto(self) -> dict[str, Any]:
        directo, api = await asyncio.gather(self._a.cambios(), self._b.cambios())
        await igualar_secuencias(self._a, self._b)
        return {"directo": directo, "api": api}

    async def _sql(self, sql: str) -> dict[str, Any]:
        await self._a.ejecutar(sql)
        await self._b.ejecutar(sql)
        return {}

    def __call__(self, que: str, datos: Any) -> Any:
        if que == "sql":
            return self._correr(self._sql(str(datos)))
        if que != "efecto" or self.pasarelas is None:
            raise ValueError(que)
        r = self._correr(self._efecto())
        directa, api = self.pasarelas
        r["funciones"] = {"directo": directa.tomar_llamadas(), "api": api.tomar_llamadas()}
        return r

    def cerrar(self) -> None:
        self._correr(self._cerrar())
        self._bucle.call_soon_threadsafe(self._bucle.stop)


def arrancar_backend(g: Gemelas, pasarela: str, jwks_url: str, puerto: int) -> subprocess.Popen[bytes]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("CE_")}
    env.update(
        {
            "CE_ENTORNO": "prueba",
            "CE_ORIGENES_PERMITIDOS": "http://localhost:5173",
            "CE_SUPABASE_URL": PROYECTO_FICTICIO,
            "CE_AUTH_MODO": "jwks",
            "CE_AUTH_JWKS_URL": jwks_url,
            "CE_AUTH_ALGORITMOS": "ES256",
            "CE_BD_URL": g.url_app_b,
            "CE_NIVEL_REGISTRO": "WARNING",
            "CE_PG_ADMIN_URL": g.servidor,  # la revisa la guarda de servidor_api
            "CE_PARIDAD_PASARELA": pasarela,
        }
    )
    orden = [sys.executable, "-m", "uvicorn", "--factory", "tests.paridad.servidor_api:app_paridad"]
    orden += ["--host", "127.0.0.1", "--port", str(puerto), "--log-level", "warning"]
    return subprocess.Popen(orden, cwd=BACKEND, env=env)


def comparar(args: argparse.Namespace, entrada: dict[str, Any], node: str) -> int:
    with tempfile.TemporaryDirectory() as tmp:  # los tokens de prueba no quedan en el repositorio
        archivo = Path(tmp) / "entrada.json"
        archivo.write_text(json.dumps(entrada), encoding="utf-8")
        orden = [node, "scripts/paridad.mjs", str(archivo), str(Path(args.salida).resolve())]
        if args.resumen_md:
            orden.append(str(Path(args.resumen_md).resolve()))
        return subprocess.run(orden, cwd=FRONTEND, check=False).returncode


def main() -> int:
    p = argparse.ArgumentParser(description="Comparación de los dos caminos de la 3.0 (B-51)")
    p.add_argument("--salida", default="paridad.json")
    p.add_argument("--resumen-md", default="")
    p.add_argument("--puerto", type=int, default=18100, help="primer puerto de los que usa la prueba")
    args = p.parse_args()
    try:
        servidor = validar_entorno("local", os.environ, "http://127.0.0.1")
    except CargaNoPermitida as exc:
        print(f"DETENIDO: {exc}")
        return 2
    node = shutil.which("node")
    if not node or not servidor or not shutil.which("docker"):
        print("DETENIDO: hacen falta CE_PG_ADMIN_URL, Node y Docker.")
        return 2

    docker = Docker()
    backend: subprocess.Popen[bytes] | None = None
    par = par_ec(kid=f"paridad-{secrets.token_hex(8)}")  # clave efímera, solo en memoria
    jwks = {"keys": [par.jwk]}
    jwks_txt = json.dumps(jwks)
    puerto: int = args.puerto
    local = "http://127.0.0.1:"
    try:
        g = asyncio.run(crear_molde(servidor))
        # Storage real: sus migraciones crean storage.buckets y storage.objects ANTES del instalador, como en Supabase
        docker.arrancar("migraciones", IMAGEN_STORAGE, env_storage(g, g.molde, puerto, jwks_txt))
        esperar(f"{local}{puerto}/status", "Storage (migraciones)")
        docker.parar_ultimo()
        asyncio.run(llenar(g))
        print(f"Bases gemelas listas, con {len(g.cuentas)} cuentas ficticias; hoy fijo: {g.hoy}.", flush=True)

        docker.arrancar("storage-a", IMAGEN_STORAGE, env_storage(g, g.a, puerto + 1, jwks_txt))
        docker.arrancar("storage-b", IMAGEN_STORAGE, env_storage(g, g.b, puerto + 2, jwks_txt))
        docker.arrancar("postgrest", IMAGEN_POSTGREST, env_postgrest(g, puerto + 3, jwks_txt))
        esperar(f"{local}{puerto + 1}/status", "Storage (directo)")
        esperar(f"{local}{puerto + 2}/status", "Storage (backend)")
        esperar(f"{local}{puerto + 53}/ready", "PostgREST")

        usuarios = {c.id: (f"{k.lower()}.ficticio@ficticio.test", c.rol) for k, c in g.cuentas.items()}
        control = Control(g)
        directa = Pasarela(
            rest=f"{local}{puerto + 3}", storage=f"{local}{puerto + 1}", usuarios=usuarios, control=control
        )
        api = Pasarela(rest=None, storage=f"{local}{puerto + 2}", usuarios=usuarios)
        control.pasarelas = (directa, api)
        with ServidorJwks(jwks) as servidor_jwks:
            backend = arrancar_backend(g, api.url, servidor_jwks.url, puerto + 4)
            esperar(f"{local}{puerto + 4}/salud", "El backend")
            codigo = comparar(
                args,
                {
                    "directo": directa.url,
                    "backend": f"{local}{puerto + 4}",
                    "clave": CLAVE_PUBLICABLE_FICTICIA,
                    "servidorApi": api.url,
                    "dependencias": g.dependencias,
                    "nombres": g.nombres,
                    "ente": g.ente,
                    "ids": {k: c.id for k, c in g.cuentas.items()},
                    "sesiones": {
                        s: {"token": token(par, g.cuentas[c].id, usuarios[g.cuentas[c].id][0], aal), "cuenta": c}
                        for s, (c, aal) in SESIONES.items()
                    },
                },
                node,
            )
        control.cerrar()
        if codigo:
            print(docker.registros())
        return codigo
    except Exception:
        print(docker.registros())
        raise
    finally:
        if backend is not None:
            backend.terminate()
        docker.cerrar()


if __name__ == "__main__":
    sys.exit(main())
