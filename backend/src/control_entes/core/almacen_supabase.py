"""Adaptador REAL de Storage de Supabase con el token del usuario (B-34; DISENO_BACKEND §4.4).

Cada operación es una petición HTTP a la API de Storage del proyecto con dos cabeceras, igual que hace la 3.0 por
medio de supabase-js (``fetchWithAuth``, ``frontend/node_modules/@supabase/supabase-js/dist/index.mjs:290-303``):

* ``apikey``: la clave PUBLICABLE del proyecto (``CE_SUPABASE_CLAVE_PUBLICABLE``; nunca ``service_role``,
  ``core/config.py`` la rechaza);
* ``Authorization: Bearer <token del usuario>``: el token que ``core/permisos.py`` ya verificó en esta petición. Así
  Storage aplica las políticas de ``storage.objects`` COMO EL USUARIO (y guarda su id como dueño del archivo, lo que
  exige el script 47): el backend no tiene más permisos que la persona.

Rutas de la API: las de ``@supabase/storage-js`` 2.118.0, la versión que usa hoy la 3.0
(``frontend/node_modules/@supabase/storage-js/package.json``; ``dist/index.mjs``):

==========================  =============================================  ===========================================
operación                   petición                                       fuente (``storage-js/dist/index.mjs``)
==========================  =============================================  ===========================================
``descargar``               ``GET  /object/<depósito>/<ruta>``             ``download``, :1198-1210
``subir``                   ``POST /object/<depósito>/<ruta>``, cabeceras  ``uploadOrUpdate``, :615-641 (``x-upsert``,
                            ``x-upsert``, ``content-type``,                ``cache-control: max-age=3600`` de
                            ``cache-control``; cuerpo = el archivo         ``DEFAULT_FILE_OPTIONS``, :598-602)
``listar``                  ``POST /object/list/<depósito>`` con           ``list``, :1547-1557 y
                            ``{prefix, limit, offset, sortBy}``            ``DEFAULT_SEARCH_OPTIONS``, :590-597
``borrar``                  ``DELETE /object/<depósito>`` con              ``remove``, :1399-1403 (pide permisos de
                            ``{"prefixes": [ruta]}``                       ``delete`` y ``select``, :1396)
``enlace_temporal``         ``POST /object/sign/<depósito>/<ruta>`` con    ``createSignedUrl``, :1060-1071 (la
                            ``{"expiresIn": s}``; responde                 dirección final es ``encodeURI(url +
                            ``{"signedURL": "/object/sign/…"}``            signedURL)``)
==========================  =============================================  ===========================================

Errores: storage-js lee del cuerpo ``statusCode`` (o ``code``) y ``message`` (``handleError``, :321-333). Aquí se
clasifican por el estado HTTP y por ese ``statusCode``: 401/403 o «row-level security» → ``AlmacenSinPermiso`` (403);
404 o «not found» → ``ArchivoNoEncontrado`` (en ``descargar``, ``None``); 409 o «already exists» → ``ArchivoYaExiste``;
413 → ``ArchivoDemasiadoGrande``; 415 o «mime» → ``TipoNoPermitido``; lo demás (5xx, redirecciones, red caída, tiempo
agotado, respuesta enorme o con otra forma) → ``AlmacenNoDisponible`` (503) y una línea en el registro técnico con la
operación, el estado y el ``statusCode`` (nunca el token, la ruta del archivo ni el mensaje).

**Por verificar en ``control-entes-prueba`` (B-43)**, porque en este equipo no hay un Storage real: el estado HTTP y el
``statusCode`` exactos que Storage devuelve en cada caso (por ejemplo, si un objeto que la política oculta llega como
400 con ``statusCode`` «404»), que el dueño (``owner``) que guarda Storage sea el ``sub`` del token, qué devuelve
``remove`` cuando ninguna política permite borrar (se espera una lista vacía) y el tiempo de respuesta con PDF de 10 MB.

Peticiones con la biblioteca estándar en un hilo aparte (como ``core/supabase_auth.py``), sin seguir redirecciones,
con tope de tiempo y de tamaño. Las pruebas inyectan un ``Transporte`` falso o hablan con un servidor local.
"""

from __future__ import annotations

import asyncio
import http.client
import json
import logging
import re
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, field
from email.message import Message
from typing import IO, Any, Final

from control_entes.core.almacen import (
    MENSAJE_NO_ENCONTRADO,
    MENSAJE_SIN_PERMISO,
    AlmacenNoDisponible,
    AlmacenSinPermiso,
    ArchivoDemasiadoGrande,
    ArchivoNoEncontrado,
    ArchivoYaExiste,
    ErrorAlmacen,
    ObjetoListado,
    TipoNoPermitido,
    UsuarioAlmacen,
    ruta_valida,
)
from control_entes.core.registro import registrar

RUTA_STORAGE: Final = "/storage/v1"
# Tiempos máximos (DISENO_BACKEND §8): las consultas cortas y la subida o bajada de un archivo de hasta 10 MB.
TIEMPO_CORTO_S: Final = 10.0
TIEMPO_ARCHIVO_S: Final = 60.0
# Tope de una descarga: el tamaño máximo del depósito (file_size_limit de su script) más 1 MB de margen. Uno que no
# esté en la tabla: 10 MB. JSON (listas, enlaces, errores): hasta 1 MB.
TAMANO_DEPOSITO: Final[Mapping[str, int]] = {
    "soportes": 10485760,  # 01_schema.sql:390
    "plantillas": 5242880,  # 30_proyectar_respuesta.sql:20
    "respaldos": 52428800,  # 17_respaldos_y_monitoreo.sql:19
    "archivo": 52428800,  # 20_norma_cgsc_y_memoria.sql:155
}
MARGEN_DESCARGA: Final = 1024 * 1024
TAMANO_POR_DEFECTO: Final = 10485760
MAXIMO_JSON: Final = 1024 * 1024
MAXIMO_ERROR: Final = 64 * 1024
# list de la 3.0 para plantillas: { limit: 1000 } (frontend/src/datos/supabase/index.ts:370)
LIMITE_LISTA: Final = 1000
# DEFAULT_FILE_OPTIONS.cacheControl de storage-js (dist/index.mjs:599)
CACHE_CONTROL: Final = "max-age=3600"

MENSAJE_SIN_RESPUESTA: Final = "El almacenamiento de archivos no respondió; intente de nuevo en unos minutos."
MENSAJE_YA_EXISTE: Final = "Ya existe un archivo con ese nombre."
MENSAJE_GRANDE: Final = "El archivo supera el tamaño máximo permitido."
MENSAJE_TIPO: Final = "Ese tipo de archivo no se admite en este depósito."

# Base: https (cualquier proyecto) o http solo en el propio equipo (pruebas con un servidor local).
_URL_BASE: Final = re.compile(
    r"^(https://[a-z0-9.-]+(:\d{1,5})?|http://(localhost|127\.0\.0\.1)(:\d{1,5})?)/storage/v1$"
)
# Depósito: nombre de los scripts (soportes, plantillas, respaldos, archivo). Ruta: ``core/almacen.ruta_valida``.
_DEPOSITO: Final = re.compile(r"^[a-z0-9_-]{1,63}$")
_ENLACE_FIRMADO: Final = re.compile(r"^/object/sign/[^\s]+$")
# encodeURI deja sin escapar: A-Z a-z 0-9 ; , / ? : @ & = + $ - _ . ! ~ * ' ( ) #
_SEGUROS_ENCODE_URI: Final = ";,/?:@&=+$-_.!~*'()#"


@dataclass(frozen=True, slots=True)
class PeticionHttp:
    metodo: str
    url: str
    cabeceras: Mapping[str, str] = field(repr=False)  # lleva el token: no se imprime
    cuerpo: bytes | None = field(default=None, repr=False)


@dataclass(frozen=True, slots=True)
class RespuestaHttp:
    estado: int
    cuerpo: bytes = field(repr=False)


class ErrorDeRed(Exception):
    """La petición no se completó (red, tiempo agotado o respuesta demasiado grande). El texto es técnico."""


type Transporte = Callable[[PeticionHttp, float, int], Awaitable[RespuestaHttp]]


class _SinRedireccion(urllib.request.HTTPRedirectHandler):
    """Una redirección no se sigue: podría llevar el token del usuario a otro sitio."""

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


def _pedir_sync(peticion: PeticionHttp, timeout_s: float, max_bytes: int) -> RespuestaHttp:
    req = urllib.request.Request(  # noqa: S310 - la dirección la arma AlmacenSupabase sobre una base validada
        peticion.url, data=peticion.cuerpo, headers=dict(peticion.cabeceras), method=peticion.metodo
    )
    abridor = urllib.request.build_opener(_SinRedireccion)
    try:
        with abridor.open(req, timeout=timeout_s) as respuesta:
            cuerpo = respuesta.read(max_bytes + 1)
            estado = int(respuesta.status)
    except urllib.error.HTTPError as exc:
        try:
            cuerpo_error = exc.read(MAXIMO_ERROR)
        except (OSError, http.client.HTTPException):
            cuerpo_error = b""
        finally:
            exc.close()
        return RespuestaHttp(exc.code, cuerpo_error)
    except (urllib.error.URLError, OSError, ValueError, http.client.HTTPException) as exc:
        raise ErrorDeRed(type(exc).__name__) from exc
    if len(cuerpo) > max_bytes:
        raise ErrorDeRed("respuesta demasiado grande")
    return RespuestaHttp(estado, cuerpo)


async def pedir_http(peticion: PeticionHttp, timeout_s: float, max_bytes: int) -> RespuestaHttp:
    """Transporte real: biblioteca estándar en un hilo aparte (no bloquea), sin redirecciones, con topes."""
    try:
        return await asyncio.wait_for(
            asyncio.to_thread(_pedir_sync, peticion, timeout_s, max_bytes), timeout=timeout_s + 1.0
        )
    except TimeoutError as exc:
        raise ErrorDeRed("tiempo agotado") from exc


def _json(cuerpo: bytes) -> Any:
    try:
        return json.loads(cuerpo.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return None


def clasificar_error(operacion: str, respuesta: RespuestaHttp) -> ErrorAlmacen:
    """Traduce una respuesta de error de Storage (ver el docstring del módulo; por verificar en B-43)."""
    datos = _json(respuesta.cuerpo)
    detalle = datos if isinstance(datos, dict) else {}
    codigo = str(detalle.get("statusCode") or detalle.get("code") or respuesta.estado)
    texto = " ".join(str(detalle.get(k) or "") for k in ("error", "message", "msg")).lower()
    estados = {str(respuesta.estado), codigo}
    if estados & {"401", "403"} or "row-level security" in texto or "unauthorized" in texto:
        return AlmacenSinPermiso(MENSAJE_SIN_PERMISO)
    if "404" in estados or "not_found" in texto or "not found" in texto:
        return ArchivoNoEncontrado(MENSAJE_NO_ENCONTRADO)
    if "409" in estados or "already exists" in texto or "duplicate" in texto:
        return ArchivoYaExiste(MENSAJE_YA_EXISTE)
    if "413" in estados or "too large" in texto or "maximum allowed size" in texto:
        return ArchivoDemasiadoGrande(MENSAJE_GRANDE)
    if "415" in estados or "mime" in texto:
        return TipoNoPermitido(MENSAJE_TIPO)
    registrar(
        logging.WARNING,
        "almacen_respuesta_inesperada",
        operacion=operacion,
        estado=respuesta.estado,
        codigo=codigo[:16],
    )
    return AlmacenNoDisponible(MENSAJE_SIN_RESPUESTA)


class AlmacenSupabase:
    """``AlmacenArchivos`` sobre la API de Storage del proyecto, siempre con el token del usuario."""

    def __init__(self, base_url: str, clave_publicable: str, transporte: Transporte | None = None) -> None:
        base = base_url.rstrip("/")
        if not _URL_BASE.match(base):
            raise ValueError("La dirección de Storage debe ser https://…/storage/v1 (http solo en el propio equipo).")
        if not clave_publicable:
            raise ValueError("Falta la clave publicable del proyecto.")
        self._base = base
        self._clave = clave_publicable
        self._transporte: Transporte = transporte or pedir_http

    @classmethod
    def desde_proyecto(cls, supabase_url: str, clave_publicable: str) -> AlmacenSupabase:
        """Con ``CE_SUPABASE_URL`` (``https://<proyecto>.supabase.co``): Storage vive en ``/storage/v1``
        (``new URL("storage/v1", baseUrl)``, ``supabase-js/dist/index.mjs:649``)."""
        return cls(supabase_url.rstrip("/") + RUTA_STORAGE, clave_publicable)

    # --- piezas comunes -------------------------------------------------------------------------------------------

    def _cabeceras(self, usuario: UsuarioAlmacen, extra: Mapping[str, str] | None = None) -> dict[str, str]:
        if not usuario.token or usuario.rol is None:
            # Sin token verificado o sin rol efectivo no se pide nada a Storage (falla cerrada; no es un error de red).
            raise AlmacenSinPermiso(MENSAJE_SIN_PERMISO)
        cabeceras = {"apikey": self._clave, "Authorization": f"Bearer {usuario.token}"}
        cabeceras.update(extra or {})
        return cabeceras

    def _url(self, *partes: str, deposito: str, ruta: str | None = None) -> str:
        if not _DEPOSITO.match(deposito):
            raise AlmacenSinPermiso("El depósito pedido no existe o no está permitido.")
        segmentos = [*partes, deposito]
        if ruta is not None:
            if not ruta_valida(ruta):
                raise ArchivoNoEncontrado(MENSAJE_NO_ENCONTRADO)
            segmentos.append(ruta)
        return self._base + "/" + "/".join(urllib.parse.quote(s, safe="/") for s in segmentos)

    async def _pedir(self, operacion: str, peticion: PeticionHttp, timeout_s: float, max_bytes: int) -> RespuestaHttp:
        try:
            return await self._transporte(peticion, timeout_s, max_bytes)
        except ErrorDeRed as exc:
            registrar(logging.WARNING, "almacen_sin_respuesta", operacion=operacion, motivo=str(exc)[:40])
            raise AlmacenNoDisponible(MENSAJE_SIN_RESPUESTA) from exc

    @staticmethod
    def _cuerpo_json(datos: object) -> bytes:
        return json.dumps(datos, ensure_ascii=False).encode("utf-8")

    # --- operaciones ------------------------------------------------------------------------------------------------

    async def descargar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bytes | None:
        try:
            url = self._url("object", deposito=deposito, ruta=ruta)
        except ArchivoNoEncontrado:
            return None
        peticion = PeticionHttp("GET", url, self._cabeceras(usuario))
        tope = TAMANO_DEPOSITO.get(deposito, TAMANO_POR_DEFECTO) + MARGEN_DESCARGA
        respuesta = await self._pedir("descargar", peticion, TIEMPO_ARCHIVO_S, tope)
        if respuesta.estado == 200:
            return respuesta.cuerpo
        error = clasificar_error("descargar", respuesta)
        if isinstance(error, ArchivoNoEncontrado):
            return None
        raise error

    async def subir(
        self, usuario: UsuarioAlmacen, deposito: str, ruta: str, contenido: bytes, tipo: str, *, reemplazar: bool
    ) -> None:
        cabeceras = self._cabeceras(
            usuario,
            {"content-type": tipo, "x-upsert": "true" if reemplazar else "false", "cache-control": CACHE_CONTROL},
        )
        peticion = PeticionHttp("POST", self._url("object", deposito=deposito, ruta=ruta), cabeceras, bytes(contenido))
        respuesta = await self._pedir("subir", peticion, TIEMPO_ARCHIVO_S, MAXIMO_JSON)
        if respuesta.estado != 200:
            raise clasificar_error("subir", respuesta)

    async def listar(self, usuario: UsuarioAlmacen, deposito: str, carpeta: str) -> list[str]:
        cuerpo = {
            "prefix": carpeta,
            "limit": LIMITE_LISTA,
            "offset": 0,
            "sortBy": {"column": "name", "order": "asc"},
        }
        cabeceras = self._cabeceras(usuario, {"content-type": "application/json"})
        url = self._url("object", "list", deposito=deposito)
        peticion = PeticionHttp("POST", url, cabeceras, self._cuerpo_json(cuerpo))
        respuesta = await self._pedir("listar", peticion, TIEMPO_CORTO_S, MAXIMO_JSON)
        if respuesta.estado != 200:
            raise clasificar_error("listar", respuesta)
        datos = _json(respuesta.cuerpo)
        if not isinstance(datos, list):
            raise clasificar_error("listar", RespuestaHttp(502, b""))
        return [str(o["name"]) for o in datos if isinstance(o, dict) and isinstance(o.get("name"), str)]

    async def listar_con_tamano(
        self, usuario: UsuarioAlmacen, deposito: str, carpeta: str, *, limite: int, descendente: bool
    ) -> list[ObjetoListado]:
        """B-37: ``list(carpeta, { limit, sortBy: { column: 'name', order } })`` de storage-js (``list``, :1547-1557:
        el cuerpo es ``{...DEFAULT_SEARCH_OPTIONS, ...options, sortBy, prefix}``) con el tamaño de ``metadata.size``."""
        cuerpo = {
            "limit": int(limite),
            "offset": 0,
            "sortBy": {"column": "name", "order": "desc" if descendente else "asc"},
            "prefix": carpeta,
        }
        cabeceras = self._cabeceras(usuario, {"content-type": "application/json"})
        url = self._url("object", "list", deposito=deposito)
        peticion = PeticionHttp("POST", url, cabeceras, self._cuerpo_json(cuerpo))
        respuesta = await self._pedir("listar_con_tamano", peticion, TIEMPO_CORTO_S, MAXIMO_JSON)
        if respuesta.estado != 200:
            raise clasificar_error("listar_con_tamano", respuesta)
        datos = _json(respuesta.cuerpo)
        if not isinstance(datos, list):
            raise clasificar_error("listar_con_tamano", RespuestaHttp(502, b""))
        objetos: list[ObjetoListado] = []
        for o in datos:
            if not isinstance(o, dict) or not isinstance(o.get("name"), str):
                continue
            meta = o.get("metadata")
            tamano = meta.get("size") if isinstance(meta, dict) else None
            valido = isinstance(tamano, int) and not isinstance(tamano, bool) and tamano >= 0
            objetos.append(ObjetoListado(str(o["name"]), tamano if valido else None))
        return objetos

    async def borrar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bool:
        if not ruta_valida(ruta):
            return False
        cabeceras = self._cabeceras(usuario, {"content-type": "application/json"})
        cuerpo = self._cuerpo_json({"prefixes": [ruta]})
        peticion = PeticionHttp("DELETE", self._url("object", deposito=deposito), cabeceras, cuerpo)
        respuesta = await self._pedir("borrar", peticion, TIEMPO_CORTO_S, MAXIMO_JSON)
        if respuesta.estado != 200:
            error = clasificar_error("borrar", respuesta)
            if isinstance(error, ArchivoNoEncontrado | AlmacenSinPermiso):
                return False
            raise error
        datos = _json(respuesta.cuerpo)
        return isinstance(datos, list) and any(isinstance(o, dict) and o.get("name") == ruta for o in datos)

    async def enlace_temporal(self, usuario: UsuarioAlmacen, deposito: str, ruta: str, segundos: int) -> str:
        cabeceras = self._cabeceras(usuario, {"content-type": "application/json"})
        cuerpo = self._cuerpo_json({"expiresIn": int(segundos)})
        peticion = PeticionHttp("POST", self._url("object", "sign", deposito=deposito, ruta=ruta), cabeceras, cuerpo)
        respuesta = await self._pedir("enlace_temporal", peticion, TIEMPO_CORTO_S, MAXIMO_JSON)
        if respuesta.estado != 200:
            raise clasificar_error("enlace_temporal", respuesta)
        datos = _json(respuesta.cuerpo)
        firmado = datos.get("signedURL") if isinstance(datos, dict) else None
        if not isinstance(firmado, str) or not _ENLACE_FIRMADO.match(firmado):
            raise clasificar_error("enlace_temporal", RespuestaHttp(502, b""))
        return urllib.parse.quote(self._base + firmado, safe=_SEGUROS_ENCODE_URI)
