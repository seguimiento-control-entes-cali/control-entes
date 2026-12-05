"""Validación real del token de acceso de Supabase (paso B-23; ``docs/backend/DISENO_BACKEND.md`` §14).

Verifica la firma EN EL SERVIDOR con las claves públicas del proyecto (JWKS), guardadas en memoria y renovadas sin
bloquear a nadie, y revisa los claims. Respaldo opcional: preguntar a Supabase Auth con caché corta (B-00c).

Contrato: ``VerificadorSupabase.verificar(token) -> Sesion`` (``core/sesion.py``); ``TokenInvalido`` / ``TokenVencido``
se responden 401 y ``AutenticacionNoDisponible`` 503 (``core/permisos.py``). El motivo exacto de cada rechazo va solo al
registro técnico como un código corto, nunca el token ni el ``sub``.

Este archivo importa ``jwt`` (PyJWT) y, para ES256/RS256, necesita también ``cryptography``: ``crear_verificador``
comprueba las dos y falla con ``DependenciaFaltante`` (el backend no arranca; no queda abierto). No toca Supabase por sí
solo: las direcciones salen de ``ConfigAuth``; las pruebas inyectan un descargador falso o un servidor local.

Todo lo que dependa de cómo se comporta el proyecto real (valor de ``iss``/``aud``, JWKS con claves *standby*, forma de
la respuesta de ``/auth/v1/user``) está **por verificar** (``docs/backend/PREGUNTAS_ABIERTAS.md`` P-20) y es
configurable.
"""

from __future__ import annotations

import asyncio
import hashlib
import http.client
import json
import logging
import math
import re
import time
import urllib.error
import urllib.request
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from email.message import Message
from typing import IO, Any, Final

import jwt
from jwt.algorithms import has_crypto
from jwt.types import Options

from control_entes.core.auth_config import ConfigAuth
from control_entes.core.contexto_bd import UsuarioInvalido, validar_sub
from control_entes.core.registro import registrar
from control_entes.core.sesion import (
    AutenticacionNoDisponible,
    Sesion,
    TokenInvalido,
    TokenVencido,
    sesion_desde_claims,
)

MAXIMO_BYTES_TOKEN: Final = 8192
MAXIMO_BYTES_JWKS: Final = 262_144  # 256 KiB
MAXIMO_CLAVES: Final = 20
MAXIMO_BYTES_RESPUESTA_AUTH: Final = 65_536
MAXIMO_ENTRADAS_CACHE: Final = 1024
MAXIMO_LLAMADAS_AUTH: Final = 8
ROL_PERMITIDO: Final = "authenticated"  # los tokens ``anon`` y ``service_role`` se rechazan
ENCABEZADOS_PROHIBIDOS: Final = ("crit", "jku", "jwk", "x5u", "x5c")
_KID: Final = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")
_URL_DESCARGABLE: Final = re.compile(r"^(https://[^/\s]+|http://(localhost|127\.0\.0\.1)(:\d{1,5})?)(/\S*)?$")
_ALGORITMO_POR_TIPO: Final = {"ES256": "EC", "RS256": "RSA"}

_OPCIONES_SOLO_FIRMA: Final[Options] = {
    "verify_signature": True,
    "verify_exp": False,
    "verify_nbf": False,
    "verify_iat": False,
    "verify_aud": False,
    "verify_iss": False,
    "verify_sub": False,
    "verify_jti": False,
    "require": [],
}


class DependenciaFaltante(Exception):
    """Falta ``cryptography`` (PyJWT sin el extra ``crypto``): no se pueden verificar firmas ES256/RS256."""


class ErrorDeRed(Exception):
    """La descarga no se pudo completar (red, tiempo agotado, dirección no permitida o respuesta demasiado grande)."""


@dataclass(frozen=True, slots=True)
class RespuestaHttp:
    estado: int
    cuerpo: bytes


type Descargador = Callable[[str, Mapping[str, str], float, int], Awaitable[RespuestaHttp]]


class _SinRedireccion(urllib.request.HTTPRedirectHandler):
    """Una redirección no se sigue (podría llevar las credenciales o la petición a otro sitio)."""

    def redirect_request(
        self,
        req: urllib.request.Request,
        fp: IO[bytes],
        code: int,
        msg: str,
        headers: Message,
        newurl: str,
    ) -> None:
        return None


def _descargar_sync(url: str, cabeceras: Mapping[str, str], timeout_s: float, max_bytes: int) -> RespuestaHttp:
    if not _URL_DESCARGABLE.match(url):
        raise ErrorDeRed("dirección no permitida")
    peticion = urllib.request.Request(url, headers=dict(cabeceras), method="GET")  # noqa: S310 - la dirección se valida arriba
    abridor = urllib.request.build_opener(_SinRedireccion)
    try:
        with abridor.open(peticion, timeout=timeout_s) as respuesta:
            cuerpo = respuesta.read(max_bytes + 1)
            estado = int(respuesta.status)
    except urllib.error.HTTPError as exc:
        exc.close()
        return RespuestaHttp(exc.code, b"")
    except (urllib.error.URLError, OSError, ValueError, http.client.HTTPException) as exc:
        raise ErrorDeRed(type(exc).__name__) from exc
    if len(cuerpo) > max_bytes:
        raise ErrorDeRed("respuesta demasiado grande")
    return RespuestaHttp(estado, cuerpo)


async def descargar_http(url: str, cabeceras: Mapping[str, str], timeout_s: float, max_bytes: int) -> RespuestaHttp:
    """GET con la biblioteca estándar en un hilo aparte (no bloquea), sin redirecciones, con tope de tiempo y tamaño."""
    try:
        return await asyncio.wait_for(
            asyncio.to_thread(_descargar_sync, url, cabeceras, timeout_s, max_bytes), timeout=timeout_s + 1.0
        )
    except TimeoutError as exc:
        raise ErrorDeRed("tiempo agotado") from exc


def _rechazo(motivo: str) -> TokenInvalido:
    """Registra el código del motivo (sin token ni usuario) y devuelve la excepción a lanzar."""
    registrar(logging.INFO, "token_rechazado", motivo=motivo)
    return TokenInvalido(motivo)


@dataclass(frozen=True, slots=True)
class ClaveJwks:
    kid: str
    algoritmo: str
    clave: Any  # objeto de clave pública de ``cryptography``


def _clave_desde_jwk(jwk: object, algoritmos: tuple[str, ...]) -> ClaveJwks | None:
    """Convierte una entrada del JWKS en clave, o ``None`` si no es aceptable (nunca falla)."""
    if not isinstance(jwk, dict):
        return None
    kid = jwk.get("kid")
    if not isinstance(kid, str) or not _KID.match(kid):
        return None
    if jwk.get("kty") not in ("EC", "RSA") or "d" in jwk or jwk.get("use") not in (None, "sig"):
        return None  # sin claves simétricas ni material privado
    try:
        pyjwk = jwt.PyJWK.from_dict(jwk)
    except (jwt.PyJWTError, ValueError, TypeError, KeyError):
        return None
    algoritmo = pyjwk.algorithm_name
    if algoritmo not in algoritmos or _ALGORITMO_POR_TIPO.get(algoritmo) != pyjwk.key_type:
        return None
    if algoritmo == "RS256" and getattr(pyjwk.key, "key_size", 0) < 2048:
        return None
    return ClaveJwks(kid, algoritmo, pyjwk.key)


def _parsear_jwks(cuerpo: bytes, algoritmos: tuple[str, ...]) -> dict[str, ClaveJwks]:
    try:
        datos = json.loads(cuerpo)
    except (ValueError, UnicodeDecodeError) as exc:
        raise ErrorDeRed("JWKS no es JSON") from exc
    claves = datos.get("keys") if isinstance(datos, dict) else None
    if not isinstance(claves, list):
        raise ErrorDeRed("JWKS sin lista de claves")
    resultado: dict[str, ClaveJwks] = {}
    for entrada in claves[:MAXIMO_CLAVES]:
        clave = _clave_desde_jwk(entrada, algoritmos)
        if clave is not None and clave.kid not in resultado:
            resultado[clave.kid] = clave
    return resultado


class AlmacenJwks:
    """Claves públicas en memoria, renovadas sin bloquear (§14.3 y §14.4)."""

    def __init__(
        self,
        config: ConfigAuth,
        descargar: Descargador = descargar_http,
        reloj: Callable[[], float] = time.monotonic,
    ) -> None:
        self._config = config
        self._descargar = descargar
        self._reloj = reloj
        self._claves: dict[str, ClaveJwks] = {}
        self._cargado_en: float | None = None
        self._ultimo_intento: float | None = None
        self._candado = asyncio.Lock()
        self._tareas: set[asyncio.Task[None]] = set()

    def _puede_intentar(self, ahora: float) -> bool:
        return self._ultimo_intento is None or ahora - self._ultimo_intento >= self._config.jwks_espera_min_s

    async def _asegurar_cargado(self) -> None:
        """Deja el almacén listo: vence las claves viejas, carga en frío y lanza la renovación en segundo plano."""
        ahora = self._reloj()
        if self._cargado_en is not None and ahora - self._cargado_en > self._config.jwks_max_edad_s:
            registrar(logging.WARNING, "jwks_vencido", segundos=int(ahora - self._cargado_en))
            self._claves = {}
            self._cargado_en = None
        if self._cargado_en is None:
            if self._candado.locked() or self._puede_intentar(ahora):
                await self._renovar()
            if not self._esta_cargado():
                raise AutenticacionNoDisponible("No hay claves de firma y no se pudieron descargar.")
            return
        toca_renovar = ahora - self._cargado_en >= self._config.jwks_intervalo_s
        if toca_renovar and not self._candado.locked() and self._puede_intentar(ahora):
            tarea = asyncio.get_running_loop().create_task(self._renovar())
            self._tareas.add(tarea)
            tarea.add_done_callback(self._tareas.discard)

    def _esta_cargado(self) -> bool:
        return self._cargado_en is not None

    async def clave(self, kid: str) -> ClaveJwks | None:
        """La clave con ese ``kid`` o ``None``. Falla con ``AutenticacionNoDisponible`` solo si no hay ninguna clave."""
        await self._asegurar_cargado()
        encontrada = self._claves.get(kid)
        if encontrada is not None:
            return encontrada
        # ``kid`` desconocido: renovar UNA vez, y como mucho cada ``jwks_espera_min_s`` para todas las peticiones.
        if self._candado.locked() or self._puede_intentar(self._reloj()):
            await self._renovar()
            return self._claves.get(kid)
        return None

    async def sin_claves_asimetricas(self) -> bool:
        """True si el JWKS se cargó bien y está vacío (el proyecto aún firma con el secreto heredado)."""
        await self._asegurar_cargado()
        return not self._claves

    async def _renovar(self) -> None:
        """Descarga y reemplaza todo el conjunto. Nunca lanza: una falla deja las claves anteriores donde estaban."""
        if self._candado.locked():  # ya hay una descarga en curso: se espera y se comparte su resultado
            async with self._candado:
                return
        async with self._candado:
            self._ultimo_intento = self._reloj()
            try:
                respuesta = await self._descargar(
                    self._config.jwks_url, {"Accept": "application/json"}, self._config.timeout_s, MAXIMO_BYTES_JWKS
                )
                if respuesta.estado != 200:
                    raise ErrorDeRed(f"HTTP {respuesta.estado}")
                nuevas = _parsear_jwks(respuesta.cuerpo, self._config.algoritmos)
            except ErrorDeRed as exc:
                registrar(logging.WARNING, "jwks_no_descargado", motivo=str(exc))
                return
            except Exception as exc:  # una falla inesperada no debe tumbar la tarea ni la petición
                registrar(logging.ERROR, "jwks_error_inesperado", tipo=type(exc).__name__)
                return
            self._claves = nuevas
            self._cargado_en = self._reloj()

    async def cerrar(self) -> None:
        for tarea in list(self._tareas):
            tarea.cancel()
        await asyncio.gather(*self._tareas, return_exceptions=True)


class VerificadorSupabase:
    """Implementa ``VerificadorToken`` con verificación local de la firma y, si se enciende, el respaldo de Auth."""

    def __init__(
        self,
        config: ConfigAuth,
        descargar: Descargador = descargar_http,
        reloj: Callable[[], float] = time.monotonic,
        ahora: Callable[[], float] = time.time,
    ) -> None:
        if config.modo == "apagado":
            raise ValueError("CE_AUTH_MODO=apagado: no se crea un verificador real.")
        self._config = config
        self._descargar = descargar
        self._reloj = reloj
        self._ahora = ahora
        self.almacen = AlmacenJwks(config, descargar, reloj)
        self._cache: dict[str, tuple[float, Sesion]] = {}  # huella del token -> (vence en el reloj, sesión)
        self._llamadas_auth = asyncio.Semaphore(MAXIMO_LLAMADAS_AUTH)

    async def verificar(self, token: str) -> Sesion:
        cabecera = _leer_encabezado(token)
        algoritmo = cabecera.get("alg")
        if isinstance(algoritmo, str) and algoritmo in self._config.algoritmos:
            return await self._verificar_local(token, algoritmo, cabecera)
        if algoritmo == "HS256" and self._config.respaldo and await self._proyecto_sin_claves_asimetricas():
            return await self._verificar_con_auth(token)
        raise _rechazo("algoritmo_no_permitido")

    async def cerrar(self) -> None:
        await self.almacen.cerrar()

    # --- camino local -----------------------------------------------------------------------------------------------

    async def _verificar_local(self, token: str, algoritmo: str, cabecera: Mapping[str, Any]) -> Sesion:
        kid = cabecera.get("kid")
        if not isinstance(kid, str) or not _KID.match(kid):
            raise _rechazo("kid_ausente_o_invalido")
        try:
            clave = await self.almacen.clave(kid)
        except AutenticacionNoDisponible:
            if self._config.respaldo:
                return await self._verificar_con_auth(token)
            raise
        if clave is None:
            raise _rechazo("kid_desconocido")
        if clave.algoritmo != algoritmo:
            raise _rechazo("algoritmo_distinto_al_de_la_clave")
        try:
            claims = jwt.decode(token, key=clave.clave, algorithms=[clave.algoritmo], options=_OPCIONES_SOLO_FIRMA)
        except jwt.PyJWTError as exc:
            raise _rechazo("firma_invalida") from exc
        return self._sesion_de(claims)

    # --- claims (una sola implementación para los dos caminos) ------------------------------------------------------

    def _sesion_de(self, claims: Mapping[str, Any]) -> Sesion:
        cfg = self._config
        ahora = self._ahora()
        if claims.get("iss") != cfg.emisor:
            raise _rechazo("iss")
        aud = claims.get("aud")
        if not (aud == cfg.audiencia if isinstance(aud, str) else isinstance(aud, list) and cfg.audiencia in aud):
            raise _rechazo("aud")
        if claims.get("role") != ROL_PERMITIDO:
            raise _rechazo("role")
        iat = _numero(claims.get("iat"))
        if iat is None or iat > ahora + cfg.tolerancia_s:
            raise _rechazo("iat")
        if "nbf" in claims:
            nbf = _numero(claims["nbf"])
            if nbf is None or nbf > ahora + cfg.tolerancia_s:
                raise _rechazo("nbf")
        try:
            validar_sub(claims.get("sub"))
        except UsuarioInvalido as exc:
            raise _rechazo("sub") from exc
        try:
            return sesion_desde_claims(claims, datetime.fromtimestamp(ahora, UTC))
        except TokenVencido:
            raise
        except TokenInvalido as exc:
            raise _rechazo("claims") from exc

    # --- respaldo: preguntar a Auth ---------------------------------------------------------------------------------

    async def _proyecto_sin_claves_asimetricas(self) -> bool:
        try:
            return await self.almacen.sin_claves_asimetricas()
        except AutenticacionNoDisponible:
            return True  # no se pudo ni cargar el JWKS: el respaldo decide (§14.5, caso a)

    async def _verificar_con_auth(self, token: str) -> Sesion:
        cfg = self._config
        reloj = self._reloj()
        huella = hashlib.sha256(token.encode("ascii")).hexdigest()
        guardada = self._cache.get(huella)
        if guardada is not None:
            if guardada[0] > reloj and guardada[1].vence.timestamp() > self._ahora():
                return guardada[1]
            del self._cache[huella]
        try:
            claims = jwt.decode(token, options={"verify_signature": False})
        except jwt.PyJWTError as exc:
            raise _rechazo("respaldo_payload") from exc
        # Los claims se revisan ANTES de preguntar a Auth: un token mal armado o vencido no cuesta una llamada. Como la
        # firma aún no se comprobó, «vencido» no se distingue de «inválido» (no se le dice nada útil a un atacante).
        try:
            sesion = self._sesion_de(claims)
        except TokenVencido as exc:
            raise _rechazo("respaldo_exp") from exc
        if self._llamadas_auth.locked():
            registrar(logging.WARNING, "auth_respaldo_saturado")
            raise AutenticacionNoDisponible("Demasiadas consultas a Auth a la vez.")
        async with self._llamadas_auth:
            try:
                respuesta = await self._descargar(
                    cfg.usuario_url,
                    {"Authorization": f"Bearer {token}", "apikey": cfg.clave_publicable, "Accept": "application/json"},
                    cfg.timeout_s,
                    MAXIMO_BYTES_RESPUESTA_AUTH,
                )
            except ErrorDeRed as exc:
                registrar(logging.WARNING, "auth_respaldo_sin_respuesta", motivo=str(exc))
                raise AutenticacionNoDisponible("Auth no respondió.") from exc
        if respuesta.estado in (401, 403):
            raise _rechazo("respaldo_rechazado_por_auth")
        if respuesta.estado != 200:
            registrar(logging.WARNING, "auth_respaldo_estado", estado=respuesta.estado)
            raise AutenticacionNoDisponible("Auth respondió con un error del servidor.")
        try:
            usuario = json.loads(respuesta.cuerpo)
        except (ValueError, UnicodeDecodeError) as exc:
            raise _rechazo("respaldo_respuesta_ilegible") from exc
        if not isinstance(usuario, dict) or usuario.get("id") != sesion.sub:
            raise _rechazo("respaldo_usuario_distinto")
        self._guardar_en_cache(huella, sesion)
        return sesion

    def _guardar_en_cache(self, huella: str, sesion: Sesion) -> None:
        reloj = self._reloj()
        duracion = min(self._config.respaldo_cache_s, sesion.vence.timestamp() - self._ahora())
        if duracion <= 0:
            return
        if len(self._cache) >= MAXIMO_ENTRADAS_CACHE:
            self._cache = {h: v for h, v in self._cache.items() if v[0] > reloj}
            while len(self._cache) >= MAXIMO_ENTRADAS_CACHE:
                del self._cache[next(iter(self._cache))]  # la más antigua (los diccionarios conservan el orden)
        self._cache[huella] = (reloj + duracion, sesion)


def _numero(valor: object) -> float | None:
    if isinstance(valor, bool) or not isinstance(valor, int | float) or not math.isfinite(valor):
        return None
    return float(valor)


def _leer_encabezado(token: object) -> dict[str, Any]:
    """Encabezado SIN confiar en él (la firma aún no se revisó). Rechaza lo que no tenga la forma esperada."""
    if not isinstance(token, str) or not token.isascii() or not 0 < len(token) <= MAXIMO_BYTES_TOKEN:
        raise _rechazo("forma")
    if token.count(".") != 2 or "" in token.split("."):
        raise _rechazo("forma")
    try:
        cabecera = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise _rechazo("encabezado") from exc
    if any(nombre in cabecera for nombre in ENCABEZADOS_PROHIBIDOS):
        raise _rechazo("encabezado_prohibido")
    return dict(cabecera)


def crear_verificador(config: ConfigAuth) -> VerificadorSupabase:
    """Crea el verificador real; falla con ``DependenciaFaltante`` si PyJWT no trae ``cryptography``."""
    if not has_crypto:
        raise DependenciaFaltante(
            "Falta la biblioteca 'cryptography' (instale pyjwt[crypto]): sin ella no se verifican firmas ES256/RS256."
        )
    return VerificadorSupabase(config)
