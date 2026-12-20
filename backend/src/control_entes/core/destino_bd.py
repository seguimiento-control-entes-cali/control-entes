"""A qué base lleva ``CE_BD_URL``: proyecto de Supabase, si está en el mismo equipo y si la conexión va cifrada.

Lo usan ``core/config.py`` (huecos H-3 y H-7 de la guía de conexión: negarse a arrancar con variables de proyectos
distintos o con el cifrado desactivado) y ``core/bd.py`` (exigir el cifrado si la cadena no dice nada). Los mensajes
nombran las variables, nunca sus valores: la cadena lleva la contraseña.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from ipaddress import ip_address
from typing import Final
from urllib.parse import parse_qs, unquote, urlparse

# Los dos proyectos de Supabase de hoy (CLAUDE.md, «Estado verificado»). Solo se usan para NEGAR cruces. Cualquier otro
# proyecto, o una base propia de la Alcaldía, no está en la lista y no se le exige nada por su nombre.
REF_PROYECTO_PRODUCCION: Final = "xnerfqmjgunqddpwpoep"
REF_PROYECTO_PRUEBA: Final = "znyodmfsuqegjhaknggt"

SSLMODES_CIFRADOS: Final[tuple[str, ...]] = ("require", "verify-ca", "verify-full")

_PROYECTO_EN_SERVIDOR: Final = re.compile(r"(?:^|\.)([a-z0-9]{20})\.supabase\.(?:co|com)$")
_PROYECTO_EN_USUARIO: Final = re.compile(r"\.([a-z0-9]{20})$")  # ce_app.<proyecto>: el pooler de Supabase
_PROYECTO_EN_OPCIONES: Final = re.compile(r"reference=([a-z0-9]{20})")  # otra forma que acepta el pooler: ?options=
_SERVIDOR_DE_SUPABASE: Final = re.compile(r"(?:^|\.)supabase\.(?:co|com)$")
# Nombre o IPv4 con puerto opcional, [IPv6] con puerto opcional, o un enchufe de Unix (/ruta)
_PUERTO_VALIDO: Final = re.compile(r"^(?:/.*|\[[^\]]+\](?::\d+)?|[^:]+(?::\d+)?)$", re.ASCII)
_PROYECTO_EN_TEXTO: Final = re.compile(r"([a-z0-9]{20})\.supabase\.(?:co|com)\b")


class CadenaInvalida(ValueError):
    """La cadena no se puede interpretar (sin el motivo exacto: podría llevar parte de la contraseña)."""


@dataclass(frozen=True, slots=True)
class DestinoBd:
    """``proyectos``: los de Supabase que nombra la cadena (vacío si es otra base). ``sslmode``: vacío si no lo dice.
    ``de_supabase``: el servidor es de Supabase aunque no se sepa de qué proyecto."""

    proyectos: frozenset[str]
    de_supabase: bool
    local: bool
    sslmode: str

    @property
    def cifrado_desactivado(self) -> bool:
        """La cadena pide, para un servidor que no es este equipo, un modo que acepta viajar sin cifrar."""
        return not self.local and bool(self.sslmode) and self.sslmode not in SSLMODES_CIFRADOS


def leer_destino(cadena: str) -> DestinoBd:
    """Interpreta la cadena igual que ``asyncpg`` (``_parse_connect_dsn_and_args``): servidor y usuario de la dirección
    y, si ahí no están, los de ``?host=`` y ``?user=``; admite varios servidores separados por comas.

    Rechaza la cadena con la contraseña mal escrita (un ``@``, ``/``, ``?`` o ``#`` sin codificar parte la dirección en
    otro sitio: se leería mal el proyecto y ``asyncpg`` mostraría un trozo de la contraseña) y la que no dice
    el servidor (``asyncpg`` lo buscaría en ``PGHOST`` o en un archivo de servicios, que aquí nadie revisa)."""
    try:
        partes = urlparse(cadena)
        opciones = {k: v[-1] for k, v in parse_qs(partes.query, strict_parsing=True).items()} if partes.query else {}
    except ValueError:
        raise CadenaInvalida from None
    antes, arroba, despues = partes.netloc.partition("@")
    usuario = unquote(antes.partition(":")[0] if arroba else "") or opciones.get("user", "")
    crudos = ((despues if arroba else antes) or opciones.get("host", "")).split(",")
    if not all(crudos) or not all(_PUERTO_VALIDO.search(s) for s in crudos):
        raise CadenaInvalida
    if "@" in despues or (not arroba and "@" in f"{partes.path}{partes.query}{partes.fragment}"):
        raise CadenaInvalida
    servidores = [_servidor(s) for s in crudos]
    hallados = [_PROYECTO_EN_SERVIDOR.search(s) for s in servidores]
    hallados.append(_PROYECTO_EN_USUARIO.search(usuario.strip().lower()))
    hallados.append(_PROYECTO_EN_OPCIONES.search(opciones.get("options", "").lower()))
    return DestinoBd(
        proyectos=frozenset(h.group(1) for h in hallados if h),
        de_supabase=any(_SERVIDOR_DE_SUPABASE.search(s) for s in servidores),
        local=all(_es_este_equipo(s) for s in servidores),
        sslmode=opciones.get("sslmode", ""),
    )


def proyecto_de_url(url: str) -> str:
    """El proyecto de ``https://<proyecto>.supabase.co/…``, o vacío."""
    hallado = _PROYECTO_EN_SERVIDOR.search((urlparse(url).hostname or "").lower())
    return hallado.group(1) if hallado else ""


def proyectos_nombrados(texto: str) -> set[str]:
    """Los proyectos que aparecen en un emisor o una dirección, también escritos con ``%`` o en mayúsculas."""
    return set(_PROYECTO_EN_TEXTO.findall(unquote(texto).lower()))


def _servidor(texto: str) -> str:
    texto = unquote(texto).strip().lower()
    if texto.startswith("["):  # [IPv6]:puerto
        return texto[1:].partition("]")[0]
    return texto if texto.startswith("/") else texto.partition(":")[0].rstrip(".")


def _es_este_equipo(servidor: str) -> bool:
    if servidor == "localhost" or servidor.startswith("/"):  # «/…»: enchufe (socket) de Unix
        return True
    try:
        return ip_address(servidor).is_loopback
    except ValueError:  # un nombre, o ninguno (asyncpg lo buscaría en PGHOST): no se sabe, se exige cifrado
        return False
