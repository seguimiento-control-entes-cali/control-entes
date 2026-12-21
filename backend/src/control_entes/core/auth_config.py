"""Configuración de la validación del token (B-23; ``docs/backend/DISENO_BACKEND.md`` §14.7).

Este archivo NO importa la biblioteca de firmas (``jwt``): así el arranque puede leer y validar las variables
``CE_AUTH_*`` aunque la biblioteca no esté instalada, y decidir con un mensaje claro. Todo valor por defecto es el
más seguro:
``CE_AUTH_MODO`` vale ``apagado`` (el backend rechaza todo token, como antes de B-23).

Como el resto de ``core/config.py``: los mensajes de error nombran la variable, nunca su valor.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Final, Literal
from urllib.parse import unquote

from control_entes.core.config import Config, ErrorConfiguracion
from control_entes.core.destino_bd import REF_PROYECTO_PRODUCCION, proyecto_de_url, proyectos_nombrados

ModoAuth = Literal["apagado", "jwks", "jwks_con_respaldo"]
MODOS: Final[tuple[ModoAuth, ...]] = ("apagado", "jwks", "jwks_con_respaldo")
# EdDSA figura como «Coming soon» en Supabase; HS256 nunca (§14.2)
ALGORITMOS_PERMITIDOS: Final[tuple[str, ...]] = ("ES256", "RS256")

VAR_AUTH_MODO: Final = "CE_AUTH_MODO"
VAR_AUTH_EMISOR: Final = "CE_AUTH_EMISOR"
VAR_AUTH_AUDIENCIA: Final = "CE_AUTH_AUDIENCIA"
VAR_AUTH_JWKS_URL: Final = "CE_AUTH_JWKS_URL"
VAR_AUTH_ALGORITMOS: Final = "CE_AUTH_ALGORITMOS"
VAR_AUTH_JWKS_INTERVALO: Final = "CE_AUTH_JWKS_INTERVALO_S"
VAR_AUTH_JWKS_MAX_EDAD: Final = "CE_AUTH_JWKS_MAX_EDAD_S"
VAR_AUTH_JWKS_ESPERA_MIN: Final = "CE_AUTH_JWKS_ESPERA_MIN_S"
VAR_AUTH_TOLERANCIA: Final = "CE_AUTH_TOLERANCIA_S"
VAR_AUTH_RESPALDO_CACHE: Final = "CE_AUTH_RESPALDO_CACHE_S"

RUTA_AUTH: Final = "/auth/v1"
RUTA_JWKS: Final = "/auth/v1/.well-known/jwks.json"
RUTA_USUARIO: Final = "/auth/v1/user"

_HTTPS: Final = re.compile(r"^https://[a-z0-9.-]+(:\d{1,5})?(/[A-Za-z0-9._~/:-]*)?$")
_HTTP_LOCAL: Final = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d{1,5})?(/[A-Za-z0-9._~/:-]*)?$")
_TEXTO_SIMPLE: Final = re.compile(r"^[\x21-\x7e]{1,200}$")  # sin espacios ni caracteres de control


@dataclass(frozen=True, slots=True)
class ConfigAuth:
    """Parámetros del verificador. Los valores por defecto son los del diseño (§14.3 a §14.5)."""

    modo: ModoAuth = "apagado"
    emisor: str = ""
    audiencia: str = "authenticated"
    jwks_url: str = ""
    usuario_url: str = ""  # solo el respaldo
    clave_publicable: str = ""  # solo el respaldo (cabecera ``apikey``)
    algoritmos: tuple[str, ...] = ALGORITMOS_PERMITIDOS
    jwks_intervalo_s: float = 600.0
    jwks_max_edad_s: float = 3600.0
    jwks_espera_min_s: float = 30.0
    tolerancia_s: float = 30.0
    respaldo_cache_s: float = 30.0
    timeout_s: float = 3.0

    @property
    def respaldo(self) -> bool:
        return self.modo == "jwks_con_respaldo"

    @classmethod
    def desde_entorno(cls, env: Mapping[str, str], config: Config) -> ConfigAuth:
        """Lee y valida las variables ``CE_AUTH_*``; junta todos los problemas en un solo ``ErrorConfiguracion``."""
        problemas: list[str] = []
        modo_txt = env.get(VAR_AUTH_MODO, "apagado").strip() or "apagado"
        modo = next((m for m in MODOS if m == modo_txt), None)
        if modo is None:
            problemas.append(f"{VAR_AUTH_MODO} debe ser uno de: {', '.join(MODOS)}")
            modo = "apagado"
        if modo == "apagado":
            if problemas:
                raise ErrorConfiguracion(problemas)
            return cls()

        base = config.supabase_url
        if not base:
            problemas.append(f"Con {VAR_AUTH_MODO}={modo} hace falta CE_SUPABASE_URL")
        if modo == "jwks_con_respaldo" and not config.clave_publicable:
            problemas.append(f"Con {VAR_AUTH_MODO}=jwks_con_respaldo hace falta CE_SUPABASE_CLAVE_PUBLICABLE")

        emisor = env.get(VAR_AUTH_EMISOR, "").strip() or (base + RUTA_AUTH if base else "")
        if not _TEXTO_SIMPLE.match(emisor) and emisor:
            problemas.append(f"{VAR_AUTH_EMISOR} no es un texto válido")
        audiencia = env.get(VAR_AUTH_AUDIENCIA, "").strip() or "authenticated"
        if not _TEXTO_SIMPLE.match(audiencia):
            problemas.append(f"{VAR_AUTH_AUDIENCIA} no es un texto válido")

        jwks_url = env.get(VAR_AUTH_JWKS_URL, "").strip() or (base + RUTA_JWKS if base else "")
        if jwks_url and not _url_permitida(jwks_url, config.entorno):
            problemas.append(f"{VAR_AUTH_JWKS_URL} debe ser https://… (http://localhost solo fuera de producción)")
        elif jwks_url and _HTTP_LOCAL.match(jwks_url) and _toca_produccion(config):
            # B-44: la prueba de carga firma sus propios tokens con una llave de prueba y la publica en un JWKS LOCAL
            # (http://127.0.0.1). Eso jamás puede convivir con la base o el proyecto de PRODUCCIÓN, aunque alguien
            # ponga CE_ENTORNO=prueba por error: se niega a arrancar (docs/backend/PRUEBA_CARGA_B44.md §3).
            problemas.append(
                f"{VAR_AUTH_JWKS_URL} local (http://localhost) no se permite con el proyecto de producción "
                "en CE_SUPABASE_URL o CE_BD_URL"
            )

        # H-3: nunca se aceptan sesiones de OTRO proyecto. Como Config ya exige que la base sea del mismo proyecto que
        # CE_SUPABASE_URL, una sesión de prueba no llega a la base real, ni al revés.
        for nombre, direccion in ((VAR_AUTH_EMISOR, emisor), (VAR_AUTH_JWKS_URL, jwks_url)):
            if proyectos_nombrados(direccion) - {proyecto_de_url(base)}:
                problemas.append(f"{nombre} es de un proyecto de Supabase distinto al de CE_SUPABASE_URL")

        algoritmos = _algoritmos(env.get(VAR_AUTH_ALGORITMOS, ""), problemas)
        intervalo = _numero(env, VAR_AUTH_JWKS_INTERVALO, 600.0, 60.0, 3600.0, problemas)
        max_edad = _numero(env, VAR_AUTH_JWKS_MAX_EDAD, 3600.0, intervalo, 86400.0, problemas)
        espera = _numero(env, VAR_AUTH_JWKS_ESPERA_MIN, 30.0, 5.0, 600.0, problemas)
        tolerancia = _numero(env, VAR_AUTH_TOLERANCIA, 30.0, 0.0, 120.0, problemas)
        cache = _numero(env, VAR_AUTH_RESPALDO_CACHE, 30.0, 1.0, 60.0, problemas)

        if problemas:
            raise ErrorConfiguracion(problemas)
        return cls(
            modo=modo,
            emisor=emisor,
            audiencia=audiencia,
            jwks_url=jwks_url,
            usuario_url=base + RUTA_USUARIO,
            clave_publicable=config.clave_publicable,
            algoritmos=algoritmos,
            jwks_intervalo_s=intervalo,
            jwks_max_edad_s=max_edad,
            jwks_espera_min_s=espera,
            tolerancia_s=tolerancia,
            respaldo_cache_s=cache,
        )


def _toca_produccion(config: Config) -> bool:
    """True si la dirección del proyecto o la cadena de la base nombran el proyecto de PRODUCCIÓN (también codificado
    con ``%``, p. ej. ``%78nerf…``)."""
    textos = (config.supabase_url, config.bd_url)
    return any(REF_PROYECTO_PRODUCCION in t.lower() or REF_PROYECTO_PRODUCCION in unquote(t).lower() for t in textos)


def _url_permitida(url: str, entorno: str) -> bool:
    return bool(_HTTPS.match(url) or (entorno != "produccion" and _HTTP_LOCAL.match(url)))


def _algoritmos(texto: str, problemas: list[str]) -> tuple[str, ...]:
    pedidos = tuple(a.strip() for a in texto.split(",") if a.strip())
    if not pedidos:
        return ALGORITMOS_PERMITIDOS
    if any(a not in ALGORITMOS_PERMITIDOS for a in pedidos):
        problemas.append(f"{VAR_AUTH_ALGORITMOS} solo admite: {', '.join(ALGORITMOS_PERMITIDOS)}")
        return ALGORITMOS_PERMITIDOS
    return tuple(dict.fromkeys(pedidos))


def _numero(
    env: Mapping[str, str], nombre: str, defecto: float, minimo: float, maximo: float, problemas: list[str]
) -> float:
    texto = env.get(nombre, "").strip()
    if not texto:
        return defecto
    try:
        valor = float(texto)
    except ValueError:
        problemas.append(f"{nombre} debe ser un número")
        return defecto
    if not math.isfinite(valor) or not minimo <= valor <= maximo:
        problemas.append(f"{nombre} debe estar entre {minimo:g} y {maximo:g}")
        return defecto
    return valor
