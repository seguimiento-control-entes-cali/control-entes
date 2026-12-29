"""Adaptador REAL de las Edge Functions de Supabase con el token del usuario (B-37; DISENO_BACKEND §4.3 y §19).

Cada llamada es la misma petición que hace hoy la 3.0 con ``supabase.functions.invoke(nombre, { body })``
(``frontend/src/datos/supabase/index.ts:137``, ``:967``, ``:987``), según ``@supabase/supabase-js`` y
``@supabase/functions-js`` 2.118.0 (la versión fijada en ``frontend/package.json:26``):

* ``POST <CE_SUPABASE_URL>/functions/v1/<nombre>``: ``new URL("functions/v1", baseUrl)``
  (``supabase-js/dist/index.mjs:650``) y ``${this.url}/${functionName}`` con método ``POST`` por defecto
  (``functions-js/dist/module/FunctionsClient.js:192`` y ``:255``); sin región (``FunctionRegion.Any``, ``:193``);
* cuerpo ``JSON.stringify(body)`` con ``Content-Type: application/json`` (``FunctionsClient.js:219-223``);
* ``apikey``: la clave PUBLICABLE y ``Authorization: Bearer <token del usuario>`` (``fetchWithAuth``,
  ``supabase-js/dist/index.mjs:290-303``). Nunca ``service_role`` ni ``x-cron-clave``.

Diferencia a propósito: no se manda ``X-Client-Info`` (``supabase-js/dist/index.mjs:33``); ninguna de las cuatro
funciones la lee. La prueba ``tests/unit/test_funciones_supabase.py`` compara byte a byte el método, la dirección, el
cuerpo y estas tres cabeceras con lo que GRABA la 3.0 real (``tests/unit/paridad_funciones.json``).

Respuestas (las funciones responden ``{ error }`` con 400/401/403/404/405/409/500, o el JSON del resultado con 200;
``gestion-cuentas/index.ts:30-31``, ``respaldo/index.ts:25-26``): ver ``traducir_respuesta``. El texto ``error`` de la
función se pasa al usuario tal cual (como hace hoy la 3.0 con ``gestion-cuentas``, ``index.ts:968-982``), cortado a
500 caracteres. Una respuesta sin ese texto, con otra forma, una red caída o un tiempo agotado → 504 (B-55: la función
pudo alcanzar a ejecutarse; con 503 la 3.0 repetía la operación en Supabase y salían dos invitaciones, dos copias o dos
correos) y una línea en el registro técnico con la función y el estado (NUNCA el token, el
cuerpo enviado ni el recibido: la clave temporal de ``gestion-cuentas`` viaja en la respuesta, ``:290-294``).

**Por verificar en ``control-entes-prueba`` (B-43)**: qué responde la pasarela de Supabase cuando la función no está
desplegada (se espera 404 sin ``error``) o falla antes de responder (``x-relay-error``), y el tiempo real de la copia de
seguridad (se le dan 120 s; el límite de tiempo de las Edge Functions del plan gratuito: por verificar).

Transporte: el mismo de Storage (``core/almacen_supabase.pedir_http``): biblioteca estándar en un hilo aparte, SIN
seguir redirecciones (llevarían el token a otro sitio), con tope de tiempo y de tamaño.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Mapping
from typing import Any, Final

from control_entes.core.almacen_supabase import ErrorDeRed, PeticionHttp, RespuestaHttp, Transporte, pedir_http
from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.funciones import (
    FUNCIONES_PERMITIDAS,
    MENSAJE_SIN_PERMISO,
    MENSAJE_SIN_RESPUESTA,
    UsuarioFunciones,
)
from control_entes.core.registro import registrar

RUTA_FUNCIONES: Final = "/functions/v1"
# Tiempos máximos por función: gestionar una cuenta hace varias llamadas a Auth y puede enviar un correo; el resumen de
# prueba envía un correo por SMTP; la copia lee todas las tablas por lotes, comprime y sube el archivo
# (respaldo/index.ts:95-149). El límite real de las Edge Functions: por verificar (B-43).
TIEMPO_POR_FUNCION_S: Final[Mapping[str, float]] = {
    "gestion-cuentas": 30.0,
    "resumen-semanal": 60.0,
    "avisos-planes": 30.0,
    "avisos-requerimientos": 30.0,
    "respaldo": 120.0,
}
MAXIMO_RESPUESTA: Final = 1024 * 1024  # JSON de la función (la vista previa de avisos es la más larga)
LARGO_MENSAJE: Final = 500

MENSAJE_NO_DESPLEGADA: Final = "La función {nombre} no está desplegada en Supabase (ver docs/DESPLIEGUE.md)."
MENSAJE_SESION: Final = "Sesión no válida. Vuelve a ingresar."

_URL_BASE: Final = re.compile(
    r"^(https://[a-z0-9.-]+(:\d{1,5})?|http://(localhost|127\.0\.0\.1)(:\d{1,5})?)/functions/v1$"
)


def _json(cuerpo: bytes) -> Any:
    try:
        return json.loads(cuerpo.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return None


def _mensaje_de(datos: Any) -> str | None:
    """El texto ``error`` de la función (``responder({ error: … })``), si viene como texto no vacío."""
    if isinstance(datos, dict):
        texto = datos.get("error")
        if isinstance(texto, str) and texto.strip():
            return texto.strip()[:LARGO_MENSAJE]
    return None


def _sin_respuesta(nombre: str, estado: int, motivo: str) -> ErrorApi:
    registrar(logging.WARNING, "funcion_respuesta_inesperada", funcion=nombre, estado=estado, motivo=motivo)
    return ErrorApi(504, MENSAJE_SIN_RESPUESTA, Codigo.RED)


def traducir_respuesta(nombre: str, respuesta: RespuestaHttp) -> dict[str, Any]:
    """El objeto JSON de una respuesta 2xx, o el ``ErrorApi`` que corresponde (por verificar en B-43):

    ========================================  ===================================================================
    la función respondió                      el backend responde
    ========================================  ===================================================================
    2xx con un objeto JSON sin ``error``      ese objeto
    2xx con ``{ error }``                     422 ``datos_invalidos`` con ese texto (la 3.0 lo muestra igual,
                                              ``index.ts:139``)
    400 con ``{ error }``                     422 ``datos_invalidos`` con ese texto (datos rechazados)
    401                                       401 ``credenciales`` (la función no aceptó la sesión)
    403 con o sin ``{ error }``               403 ``sin_permiso`` con el texto de la función o el genérico
    404 con ``{ error }``                     404 ``no_encontrado`` con ese texto (p. ej. «La cuenta no existe.»)
    404 sin ``{ error }``                     503 ``red``: la función no está desplegada (como la 3.0, ``:975-977``)
    409 con ``{ error }``                     409 ``conflicto`` con ese texto
    500 con ``{ error }``                     502 ``otro`` con ese texto (la función se ejecutó y falló, p. ej.
                                              «Faltan los secretos SMTP_USER y SMTP_PASS de la función.»)
    otra cosa (5xx sin texto, 3xx, no JSON)   504 ``red`` y una línea en el registro técnico
    ========================================  ===================================================================
    """
    datos = _json(respuesta.cuerpo)
    mensaje = _mensaje_de(datos)
    estado = respuesta.estado
    if 200 <= estado < 300:
        if not isinstance(datos, dict):
            raise _sin_respuesta(nombre, estado, "cuerpo_no_es_objeto")
        if mensaje is not None:
            raise ErrorApi(422, mensaje, Codigo.DATOS_INVALIDOS)
        return datos
    if estado == 401:
        raise ErrorApi(401, mensaje or MENSAJE_SESION, Codigo.CREDENCIALES, {"WWW-Authenticate": "Bearer"})
    if estado == 403:
        raise ErrorApi(403, mensaje or MENSAJE_SIN_PERMISO, Codigo.SIN_PERMISO)
    if estado == 404 and mensaje is None:
        registrar(logging.WARNING, "funcion_no_desplegada", funcion=nombre, estado=estado)
        raise ErrorApi(503, MENSAJE_NO_DESPLEGADA.format(nombre=nombre), Codigo.RED, {"Retry-After": "5"})
    if mensaje is not None:
        if estado == 400:
            raise ErrorApi(422, mensaje, Codigo.DATOS_INVALIDOS)
        if estado == 404:
            raise ErrorApi(404, mensaje, Codigo.NO_ENCONTRADO)
        if estado == 409:
            raise ErrorApi(409, mensaje, Codigo.CONFLICTO)
        if estado == 500:
            registrar(logging.WARNING, "funcion_fallo", funcion=nombre, estado=estado)
            raise ErrorApi(502, mensaje, Codigo.OTRO)
    raise _sin_respuesta(nombre, estado, "estado_no_esperado")


class FuncionesSupabase:
    """``FuncionesServidor`` sobre ``/functions/v1`` del proyecto, siempre con el token del usuario."""

    def __init__(self, base_url: str, clave_publicable: str, transporte: Transporte | None = None) -> None:
        base = base_url.rstrip("/")
        if not _URL_BASE.match(base):
            raise ValueError("La dirección de las funciones debe ser https://…/functions/v1 (http solo en el equipo).")
        if not clave_publicable:
            raise ValueError("Falta la clave publicable del proyecto.")
        self._base = base
        self._clave = clave_publicable
        self._transporte: Transporte = transporte or pedir_http

    @classmethod
    def desde_proyecto(cls, supabase_url: str, clave_publicable: str) -> FuncionesSupabase:
        """Con ``CE_SUPABASE_URL`` (``https://<proyecto>.supabase.co``): ``new URL("functions/v1", baseUrl)``."""
        return cls(supabase_url.rstrip("/") + RUTA_FUNCIONES, clave_publicable)

    async def invocar(self, usuario: UsuarioFunciones, nombre: str, cuerpo: Mapping[str, Any]) -> dict[str, Any]:
        if nombre not in FUNCIONES_PERMITIDAS:
            raise ErrorApi(403, "La función pedida no existe o no está permitida.", Codigo.SIN_PERMISO)
        if not usuario.token or usuario.rol is None:
            # Sin token verificado o sin rol efectivo no se llama a nadie (falla cerrada; no es un error de red).
            raise ErrorApi(403, MENSAJE_SIN_PERMISO, Codigo.SIN_PERMISO)
        cabeceras = {
            "Content-Type": "application/json",
            "apikey": self._clave,
            "Authorization": f"Bearer {usuario.token}",
        }
        # JSON.stringify: sin espacios y sin escapar los caracteres no ASCII (mismos bytes que la 3.0).
        datos = json.dumps(dict(cuerpo), ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        peticion = PeticionHttp("POST", f"{self._base}/{nombre}", cabeceras, datos)
        try:
            respuesta = await self._transporte(peticion, TIEMPO_POR_FUNCION_S[nombre], MAXIMO_RESPUESTA)
        except ErrorDeRed as exc:
            registrar(logging.WARNING, "funcion_sin_respuesta", funcion=nombre, motivo=str(exc)[:40])
            raise ErrorApi(504, MENSAJE_SIN_RESPUESTA, Codigo.RED) from exc
        return traducir_respuesta(nombre, respuesta)
