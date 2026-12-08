"""Guardas de la prueba de carga (B-44). Se revisan ANTES de crear la llave de prueba, abrir una conexión o arrancar el
backend; los mensajes nunca muestran una cadena de conexión (llevaría la contraseña).

Dos partes (docs/backend/PRUEBA_CARGA_B44.md §2):

* ``real``: lectura contra ``control-entes-prueba`` por el pooler. La cadena (``CE_PRUEBA_BD_URL``) debe pasar la MISMA
  guarda de las pruebas reales de B-43 (``tests/prueba_real/guardas.py``: ref de prueba, usuario ``ce_app.<ref>``,
  puerto 6543, ``sslmode`` cifrado, sin el ref de producción).
* ``local``: base PostgreSQL DESECHABLE que crea el propio runner; el servidor debe ser local (127.0.0.1/localhost).

En las dos: ``CE_ENTORNO`` no puede ser ``produccion``, el identificador de producción no puede aparecer (ni
codificado con ``%``) en NINGUNA variable ``CE_*`` y el backend que se mide debe escuchar en 127.0.0.1.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Final, Literal
from urllib.parse import unquote, urlsplit

from tests.prueba_real.guardas import REF_PRODUCCION, UrlNoPermitida, validar_url_prueba_real

Parte = Literal["real", "local"]
PARTES: Final[tuple[Parte, ...]] = ("real", "local")
VAR_URL_REAL: Final = "CE_PRUEBA_BD_URL"
VAR_URL_LOCAL: Final = "CE_PG_ADMIN_URL"
_SERVIDORES_LOCALES: Final = ("127.0.0.1", "localhost", "::1")


class CargaNoPermitida(Exception):
    """La prueba de carga no puede correr con esta configuración (motivo sin valores secretos)."""


def _nombra_produccion(texto: str) -> bool:
    # Primero se decodifica y LUEGO se pasa a minúsculas: «%58NERF…» decodifica a «XNERF…» (validación B-44: al revés,
    # «%58» quedaba como «X» mayúscula y no se detectaba; un nombre de servidor no distingue mayúsculas).
    return REF_PRODUCCION in texto.lower() or REF_PRODUCCION in unquote(texto).lower()


def validar_entorno(parte: str, env: Mapping[str, str], url_backend: str) -> str:
    """Devuelve la cadena de la base que usará la parte pedida; si algo no cuadra, ``CargaNoPermitida``."""
    if parte not in PARTES:
        raise CargaNoPermitida(f"Parte desconocida: debe ser una de {', '.join(PARTES)}.")
    if env.get("CE_ENTORNO", "").strip().lower() == "produccion":
        raise CargaNoPermitida("CE_ENTORNO=produccion: la prueba de carga nunca corre en producción.")
    for nombre, valor in env.items():
        if (nombre.startswith("CE_") or nombre == "DATABASE_URL") and _nombra_produccion(valor):
            raise CargaNoPermitida(f"{nombre} nombra el proyecto de PRODUCCIÓN: la prueba de carga se detiene.")
    partes_backend = urlsplit(url_backend)
    if partes_backend.scheme != "http" or partes_backend.hostname not in _SERVIDORES_LOCALES:
        raise CargaNoPermitida("El backend que se mide debe escuchar en http://127.0.0.1 (dentro del runner).")
    if parte == "real":
        try:
            return validar_url_prueba_real(env.get(VAR_URL_REAL, ""))
        except UrlNoPermitida as exc:
            raise CargaNoPermitida(f"{VAR_URL_REAL}: {exc}") from exc
    url = env.get(VAR_URL_LOCAL, "").strip()
    if not url:
        raise CargaNoPermitida(f"Falta {VAR_URL_LOCAL} (servidor PostgreSQL desechable del runner).")
    try:
        servidor = urlsplit(url).hostname
    except ValueError as exc:
        raise CargaNoPermitida(f"{VAR_URL_LOCAL} no tiene un formato válido.") from exc
    if servidor not in _SERVIDORES_LOCALES:
        raise CargaNoPermitida(f"{VAR_URL_LOCAL} debe ser un servidor local (127.0.0.1): la parte 2 es desechable.")
    return url
