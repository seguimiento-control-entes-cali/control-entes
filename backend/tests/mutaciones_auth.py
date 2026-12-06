"""Mutaciones de B-23 (``core/supabase_auth.py``): se estropea una línea a propósito y se mira si alguna prueba lo nota.

Archivo propio (no ``tests/mutaciones.py``, que modifica el PR #78). Misma idea y misma clasificación:

* ``DETECTADA``: pytest salió con 1 (hubo pruebas ejecutadas y alguna falló);
* ``NO DETECTADA``: pytest salió con 0 y pasó al menos una prueba (esa regla no la vigila ninguna prueba: puede ser una
  defensa en profundidad, y se explica en el informe);
* ``SIN PRUEBAS``: pytest no ejecutó nada (no cuenta); ``ERROR DE EJECUCIÓN``: el código mutado ni se importa;
* ``NO ENCONTRADO``: el texto a cambiar no aparece EXACTAMENTE una vez (el código cambió: la mutación no vale).

El archivo se restaura siempre (también si algo falla) y se comprueba que quedó idéntico, byte a byte.

USO, desde ``backend/`` (``cryptography`` ya es dependencia de ejecución: ``pyjwt[crypto]``, 5-dic-2026; si faltara,
las pruebas de firmas fallarían al importar)::

    python -m tests.mutaciones_auth            # todas
    python -m tests.mutaciones_auth M2 M6      # solo esas

Nunca toca Supabase ni datos: solo archivos del repositorio.
"""

from __future__ import annotations

import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

RAIZ_BACKEND = Path(__file__).resolve().parents[1]
CORE = RAIZ_BACKEND / "src/control_entes/core"
VERIFICADOR = CORE / "supabase_auth.py"
CONFIG_AUTH = CORE / "auth_config.py"
PERMISOS = CORE / "permisos.py"
SESION = CORE / "sesion.py"

PRUEBAS = [
    "tests/unit/test_supabase_auth_basico.py",
    "tests/unit/test_supabase_auth_firmas.py",
    "tests/unit/test_supabase_auth_http.py",
    "tests/unit/test_supabase_auth_app.py",
    "tests/unit/test_auth_config.py",
]


@dataclass(frozen=True, slots=True)
class Mutacion:
    id: str
    descripcion: str
    archivo: Path
    viejo: str
    nuevo: str


MUTACIONES: list[Mutacion] = [
    Mutacion(
        "M0", "sin mutación (control: todo debe pasar)", VERIFICADOR, "MAXIMO_CLAVES: Final", "MAXIMO_CLAVES: Final"
    ),
    Mutacion(
        "M1",
        "la lista blanca de algoritmos se ignora (cualquier alg va al camino local)",
        VERIFICADOR,
        "if isinstance(algoritmo, str) and algoritmo in self._config.algoritmos:",
        "if isinstance(algoritmo, str):",
    ),
    Mutacion(
        "M2",
        "no se exige role = authenticated (pasarían anon y service_role)",
        VERIFICADOR,
        'if claims.get("role") != ROL_PERMITIDO:',
        'if False and claims.get("role") != ROL_PERMITIDO:',
    ),
    Mutacion(
        "M3",
        "no se revisa iss",
        VERIFICADOR,
        'if claims.get("iss") != cfg.emisor:',
        'if False and claims.get("iss") != cfg.emisor:',
    ),
    Mutacion(
        "M4",
        "no se revisa aud",
        VERIFICADOR,
        "if not (aud == cfg.audiencia if isinstance(aud, str) else isinstance(aud, list) and cfg.audiencia in aud):",
        "if False:",
    ),
    Mutacion(
        "M5",
        "la firma no se verifica (verify_signature = False)",
        VERIFICADOR,
        '"verify_signature": True,',
        '"verify_signature": False,',
    ),
    Mutacion(
        "M6",
        "sin espera mínima: un kid desconocido siempre vuelve a descargar el JWKS (martilleo)",
        VERIFICADOR,
        "return self._ultimo_intento is None or ahora - self._ultimo_intento >= self._config.jwks_espera_min_s",
        "return True",
    ),
    Mutacion(
        "M7",
        "las claves no tienen edad máxima (JWKS caído para siempre sigue verificando)",
        VERIFICADOR,
        "ahora - self._cargado_en > self._config.jwks_max_edad_s",
        "ahora - self._cargado_en > 10**12",
    ),
    Mutacion(
        "M8",
        "no se compara el alg del token con el de la clave",
        VERIFICADOR,
        "if clave.algoritmo != algoritmo:",
        "if False:",
    ),
    Mutacion(
        "M9",
        "no se rechazan los encabezados jku/jwk/x5u/x5c/crit",
        VERIFICADOR,
        'ENCABEZADOS_PROHIBIDOS: Final = ("crit", "jku", "jwk", "x5u", "x5c")',
        "ENCABEZADOS_PROHIBIDOS: Final = ()",
    ),
    Mutacion(
        "M10",
        "el sub ya no se valida como UUID canónico y no nulo (solo lo que revisa sesion_desde_claims)",
        VERIFICADOR,
        'validar_sub(claims.get("sub"))',
        'claims.get("sub")',
    ),
    Mutacion(
        "M11",
        "el HS256 pasa al respaldo aunque el proyecto SÍ tenga claves asimétricas (amplificación hacia Auth)",
        VERIFICADOR,
        'algoritmo == "HS256" and self._config.respaldo and await self._proyecto_sin_claves_asimetricas()',
        'algoritmo == "HS256" and self._config.respaldo',
    ),
    Mutacion(
        "M12",
        "la descarga sigue redirecciones",
        VERIFICADOR,
        "abridor = urllib.request.build_opener(_SinRedireccion)",
        "abridor = urllib.request.build_opener()",
    ),
    Mutacion(
        "M13",
        "la respuesta 503 de «Auth no disponible» pasa a 401 (la app cerraría la sesión del usuario)",
        PERMISOS,
        'raise _denegar(request, 503, "El servicio de autenticación no está disponible.", Codigo.RED) from exc',
        'raise _denegar(request, 401, "El servicio de autenticación no está disponible.", Codigo.RED) from exc',
    ),
    Mutacion(
        "M14",
        "el JWKS acepta claves simétricas (oct)",
        VERIFICADOR,
        'if jwk.get("kty") not in ("EC", "RSA") or "d" in jwk or jwk.get("use") not in (None, "sig"):',
        'if "d" in jwk or jwk.get("use") not in (None, "sig"):',
    ),
    Mutacion(
        "M15",
        "HS256 aparece en los algoritmos permitidos por defecto",
        CONFIG_AUTH,
        'ALGORITMOS_PERMITIDOS: Final[tuple[str, ...]] = ("ES256", "RS256")',
        'ALGORITMOS_PERMITIDOS: Final[tuple[str, ...]] = ("ES256", "RS256", "HS256")',
    ),
    Mutacion(
        "M16",
        "no se revisa iat (token emitido «en el futuro»)",
        VERIFICADOR,
        "if iat is None or iat > ahora + cfg.tolerancia_s:",
        "if False:",
    ),
    Mutacion(
        "M17",
        "no se revisa nbf (token que aún no vale)",
        VERIFICADOR,
        "if nbf is None or nbf > ahora + cfg.tolerancia_s:",
        "if False:",
    ),
    Mutacion(
        "M18",
        "el vencimiento exp no se revisa",
        SESION,
        "if vence <= (ahora or datetime.now(UTC)):",
        "if False:",
    ),
    Mutacion(
        "M19",
        "exp con tolerancia (un token vencido hace 60 s todavía entra)",
        SESION,
        "if vence <= (ahora or datetime.now(UTC)):",
        "if vence.timestamp() + 60 <= (ahora or datetime.now(UTC)).timestamp():",
    ),
    Mutacion(
        "M20",
        "el aal del token se ignora: toda sesión cuenta como aal2",
        SESION,
        'aal: Aal = "aal2" if claims.get("aal") == "aal2" else "aal1"',
        'aal: Aal = "aal2"',
    ),
    Mutacion(
        "M21",
        "admin sin aal2 conserva su rol (regla de supabase/27)",
        SESION,
        'if perfil.rol is Rol.ADMIN and aal != "aal2":',
        "if False:",
    ),
    Mutacion(
        "M22",
        "un kid desconocido nunca renueva el JWKS (la rotación de claves no se aprende)",
        VERIFICADOR,
        "if self._candado.locked() or self._puede_intentar(self._reloj()):\n            await self._renovar()",
        "if False:\n            await self._renovar()",
    ),
]


def contar(salida: str) -> dict[str, int]:
    """Cuenta de la línea final de pytest (con ``-q`` es, por ejemplo, ``1 failed, 217 passed in 3.10s``)."""
    lineas = [ln for ln in salida.strip().splitlines() if ln.strip()]
    ultima = lineas[-1] if lineas else ""
    return {k: int(n) for n, k in re.findall(r"(\d+) (passed|failed|skipped|errors?|xfailed|xpassed)", ultima)}


def clasificar(codigo: int, salida: str) -> str:
    cuenta = contar(salida)
    ejecutadas = cuenta.get("passed", 0) + cuenta.get("failed", 0)
    if codigo == 1 and cuenta.get("failed", 0) > 0 and ejecutadas > 0:
        return "DETECTADA"
    if codigo == 0 and cuenta.get("passed", 0) > 0:
        return "NO DETECTADA"
    if codigo in (1, 2, 3, 4) and ("error" in cuenta or "errors" in cuenta or codigo != 1):
        return "ERROR DE EJECUCIÓN"
    return "SIN PRUEBAS"


def correr() -> tuple[int, str]:
    r = subprocess.run(
        [sys.executable, "-m", "pytest", *PRUEBAS, "-q", "-x", "-p", "no:cacheprovider"],
        cwd=RAIZ_BACKEND,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    return r.returncode, r.stdout + r.stderr


def aplicar(m: Mutacion) -> str:
    original = m.archivo.read_bytes()
    texto = original.decode("utf-8")
    crlf = "\r\n" in texto
    plano = texto.replace("\r\n", "\n")
    if plano.count(m.viejo) != 1:
        return "NO ENCONTRADO"
    mutado = plano.replace(m.viejo, m.nuevo, 1)
    if crlf:
        mutado = mutado.replace("\n", "\r\n")
    try:
        m.archivo.write_bytes(mutado.encode("utf-8"))
        codigo, salida = correr()
    finally:
        m.archivo.write_bytes(original)
    if m.archivo.read_bytes() != original:  # pragma: no cover - no debería pasar
        raise RuntimeError(f"{m.archivo} no quedó idéntico")
    return clasificar(codigo, salida)


def main(ids: list[str]) -> int:
    elegidas = [m for m in MUTACIONES if not ids or m.id in ids]
    codigo, salida = correr()
    if "skipped" in contar(salida):
        sys.stdout.write(
            "AVISO: hay pruebas omitidas (¿falta cryptography?); las mutaciones pueden salir sin detectar.\n"
        )
    sys.stdout.write(f"base (sin mutar): código {codigo}; {salida.strip().splitlines()[-1]}\n")
    peor = 0
    for m in elegidas:
        resultado = aplicar(m)
        sys.stdout.write(f"{m.id:4} {resultado:20} {m.descripcion}\n")
        if m.id == "M0" and resultado != "NO DETECTADA":
            peor = 1  # el control debe pasar limpio
    return peor


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
