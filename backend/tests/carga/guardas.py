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


# --- Parte «render»: el servidor REAL de prueba en Render (docs/backend/PRUEBA_CARGA_B44.md §12) ----------------------
# Solo lecturas, contra un servicio *.onrender.com cuyo nombre dice que es de PRUEBA o de ENSAYOS. El nombre no basta
# (un servicio puede cambiar de papel sin cambiar de dirección: DIAGNOSTICO_CONEXION_18DIC.md, paso b3); por eso hay
# una segunda barrera en ``tests/carga/render.py``: los tokens salen SOLO de control-entes-prueba y la carga no empieza
# si el servidor no los acepta (un servidor que verifica con las llaves de producción responde 401 y la corrida se
# detiene).
URL_RENDER_PRUEBA: Final = "https://control-entes-backend-prueba.onrender.com"
_DOMINIO_RENDER: Final = ".onrender.com"
_PALABRAS_DE_PRUEBA: Final = ("prueba", "ensayo")
_PALABRAS_DE_PRODUCCION: Final = ("prod",)  # «prod», «produccion», «production»
# Lista CERRADA de servicios (validación del PR #236): sin ella, cualquier «<algo>-prueba.onrender.com» de un tercero
# pasaba las guardas y recibía los tokens REALES de las cuentas ficticias en ``/identidad/yo`` (la segunda barrera, el
# 401, no protege de un servidor ajeno que responde 200). El servicio de ensayos del paso b3 se agrega aquí, con su
# nombre exacto, el día que exista.
SERVICIOS_RENDER_PERMITIDOS: Final = frozenset({"control-entes-backend-prueba"})


def validar_url_render(url: str) -> str:
    """Devuelve la dirección normalizada (``https://<servicio>.onrender.com``) o ``CargaNoPermitida``."""
    texto = (url or "").strip()
    if not texto:
        raise CargaNoPermitida("Falta la dirección del servidor de Render.")
    if _nombra_produccion(texto):
        raise CargaNoPermitida("La dirección nombra el proyecto de PRODUCCIÓN: la prueba de carga se detiene.")
    try:
        partes = urlsplit(texto)
        puerto = partes.port
    except ValueError as exc:
        raise CargaNoPermitida("La dirección del servidor de Render no tiene un formato válido.") from exc
    servidor = (partes.hostname or "").lower()
    if partes.scheme != "https":
        raise CargaNoPermitida("El servidor de Render se mide solo por https.")
    if partes.username is not None or partes.password is not None or puerto is not None:
        raise CargaNoPermitida("La dirección de Render no puede llevar usuario, contraseña ni puerto.")
    if partes.path not in ("", "/") or partes.query or partes.fragment:
        raise CargaNoPermitida("La dirección de Render debe ser solo el servidor (sin ruta, consulta ni fragmento).")
    if not servidor.endswith(_DOMINIO_RENDER):
        raise CargaNoPermitida("Solo se mide un servicio de Render (*.onrender.com).")
    servicio = servidor.removesuffix(_DOMINIO_RENDER)
    if not servicio or "." in servicio or not all(c.isascii() and (c.isalnum() or c == "-") for c in servicio):
        raise CargaNoPermitida("El nombre del servicio de Render no es válido.")
    if any(p in servicio for p in _PALABRAS_DE_PRODUCCION):
        raise CargaNoPermitida("El servicio de Render parece de PRODUCCIÓN: la prueba de carga se detiene.")
    if not any(p in servicio for p in _PALABRAS_DE_PRUEBA):
        raise CargaNoPermitida("El servicio de Render debe ser de prueba o de ensayos (su nombre debe decirlo).")
    if servicio not in SERVICIOS_RENDER_PERMITIDOS:
        raise CargaNoPermitida("El servicio de Render no está en la lista de servidores de prueba permitidos.")
    return f"https://{servidor}"


def validar_entorno_render(env: Mapping[str, str], url_render: str) -> str:
    """Guardas de la parte ``render``: las mismas de entorno que las otras partes más la dirección de Render."""
    if env.get("CE_ENTORNO", "").strip().lower() == "produccion":
        raise CargaNoPermitida("CE_ENTORNO=produccion: la prueba de carga nunca corre en producción.")
    for nombre, valor in env.items():
        if (nombre.startswith("CE_") or nombre == "DATABASE_URL") and _nombra_produccion(valor):
            raise CargaNoPermitida(f"{nombre} nombra el proyecto de PRODUCCIÓN: la prueba de carga se detiene.")
    return validar_url_render(url_render)
