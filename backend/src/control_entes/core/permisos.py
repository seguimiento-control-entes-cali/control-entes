"""Matriz de permisos que NIEGA POR DEFECTO (paso B-06; DISENO_BACKEND §5).

Cada ruta debe declarar su acceso con una de estas cuatro formas, en ``dependencies=[...]``:

* ``acceso_publico()``        sin sesión (solo ``/salud``);
* ``acceso_sesion()``         token válido, sin exigir rol (p. ej. activar la verificación en dos pasos);
* ``acceso_cualquier_rol()``  token válido y rol efectivo (cualquier cuenta activa);
* ``acceso_roles(Rol.X, …)``  token válido y uno de esos roles efectivos.

Una ruta SIN declaración responde 403: lo garantiza ``guardia_negar_por_defecto``, instalada en toda la aplicación.
Además ``rutas_sin_politica`` permite a una prueba recorrer todas las rutas y fallar si alguna no declara su acceso.

El rol sale del perfil (no del token) y con la misma regla que ``current_rol()`` (``sesion.rol_efectivo``). La
base sigue siendo la última defensa: aquí solo se filtra por rol; la dependencia y las filas las recorta la base.
Todo intento denegado se registra (rol, ruta, hora, id de petición) sin datos personales.
"""

from __future__ import annotations

import logging
from collections.abc import Collection
from dataclasses import dataclass, field
from typing import Final, Literal, cast

from fastapi import Depends, FastAPI, Request
from fastapi.params import Depends as ParamDepends
from fastapi.routing import APIRoute, iter_route_contexts
from starlette.exceptions import WebSocketException
from starlette.requests import HTTPConnection
from starlette.routing import BaseRoute
from starlette.status import WS_1008_POLICY_VIOLATION

from control_entes.core.errores import Codigo, ErrorApi, id_de_peticion
from control_entes.core.registro import plantilla_de_ruta, registrar
from control_entes.core.sesion import (
    AutenticacionNoDisponible,
    PerfilesVacios,
    ProveedorPerfiles,
    Rol,
    Sesion,
    TokenInvalido,
    TokenVencido,
    VerificadorRechazaTodo,
    VerificadorToken,
    rol_efectivo,
)

TipoAcceso = Literal["publico", "sesion", "cualquier_rol", "roles"]

# Rutas que FastAPI agrega por su cuenta y que no son ``APIRoute``; solo existen en desarrollo
# (``Config.documentacion_visible``).
RUTAS_DE_DOCUMENTACION: Final[frozenset[str]] = frozenset({"/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc"})


@dataclass(frozen=True, slots=True)
class ContextoAcceso:
    """Resultado de evaluar la política de una ruta.

    ``token`` (B-34) es el token de acceso YA VERIFICADO de esta petición: el adaptador de Storage lo reenvía tal cual
    para que las políticas de ``storage.objects`` decidan como el usuario (DISENO_BACKEND §4.4). No se imprime
    (``repr=False``) ni se compara, y nunca va al registro técnico.
    """

    sesion: Sesion | None
    rol: Rol | None
    token: str | None = field(default=None, repr=False, compare=False)


MENSAJE_SIN_AUTENTICACION: Final = "El servicio de autenticación no está disponible."


def token_de_cabecera(request: Request) -> str | None:
    partes = request.headers.get("authorization", "").split()
    if len(partes) == 2 and partes[0].lower() == "bearer":
        return partes[1]
    return None


def _denegar(
    conexion: HTTPConnection, estado: int, detalle: str, codigo: Codigo, rol: Rol | None = None
) -> ErrorApi | WebSocketException:
    """Registra el intento denegado (sin datos personales) y devuelve el error a lanzar.

    Acepta cualquier ``HTTPConnection`` (B-14): una conexión websocket no tiene método ni respuesta HTTP, así que se
    devuelve un ``WebSocketException`` con código 1008 (violación de política) y se registra ``metodo=WEBSOCKET``.
    """
    es_websocket = conexion.scope["type"] == "websocket"
    registrar(
        logging.WARNING,
        "acceso_denegado",
        id_peticion=id_de_peticion(conexion),
        ruta=plantilla_de_ruta(conexion.scope),
        metodo="WEBSOCKET" if es_websocket else str(conexion.scope.get("method", "")),
        estado=estado,
        codigo=codigo.value,
        rol=rol.value if rol else None,
    )
    if es_websocket:
        return WebSocketException(code=WS_1008_POLICY_VIOLATION, reason=detalle)
    cabeceras = {"WWW-Authenticate": "Bearer"} if estado == 401 else {"Retry-After": "5"} if estado == 503 else None
    return ErrorApi(estado, detalle, codigo, cabeceras)


async def sesion_de_la_peticion(request: Request, token: str) -> Sesion:
    """La sesión de ``token``, verificada UNA sola vez por petición (el resultado, bueno o malo, se guarda en ella).

    La piden el tope de peticiones (``core/limite_peticiones.py``, antes de leer el cuerpo) y la política de la ruta.
    """
    previo: Sesion | TokenInvalido | AutenticacionNoDisponible | None = getattr(request.state, "token_revisado", None)
    if previo is None:
        verificador: VerificadorToken = getattr(request.app.state, "verificador", None) or VerificadorRechazaTodo()
        try:
            previo = await verificador.verificar(token)
        except (TokenInvalido, AutenticacionNoDisponible) as exc:
            previo = exc
        request.state.token_revisado = previo
    if isinstance(previo, Sesion):
        return previo
    raise previo


@dataclass(frozen=True, slots=True)
class Politica:
    """Dependencia que evalúa el acceso de una ruta. Una instancia por declaración."""

    tipo: TipoAcceso
    roles: frozenset[Rol] = frozenset()

    def __post_init__(self) -> None:
        if self.tipo == "roles" and not self.roles:
            raise ValueError("acceso_roles() necesita al menos un rol: sin roles nadie podría entrar.")

    def describir(self) -> str:
        if self.tipo != "roles":
            return self.tipo
        return "roles: " + ", ".join(sorted(r.value for r in self.roles))

    async def __call__(self, request: Request) -> ContextoAcceso:
        if self.tipo == "publico":
            return ContextoAcceso(None, None)

        token = token_de_cabecera(request)
        if token is None:
            raise _denegar(
                request, 401, "Falta el token de acceso (cabecera Authorization: Bearer).", Codigo.CREDENCIALES
            )
        try:
            sesion = await sesion_de_la_peticion(request, token)
        except TokenVencido as exc:
            raise _denegar(request, 401, "El token venció; vuelva a ingresar.", Codigo.CREDENCIALES) from exc
        except TokenInvalido as exc:
            raise _denegar(request, 401, "El token de acceso no es válido.", Codigo.CREDENCIALES) from exc
        except AutenticacionNoDisponible as exc:  # falla ajena al usuario: 503, para que la app no cierre su sesión
            raise _denegar(request, 503, MENSAJE_SIN_AUTENTICACION, Codigo.RED) from exc

        if self.tipo == "sesion":
            return self._entregar(request, ContextoAcceso(sesion, None, token))

        perfiles: ProveedorPerfiles = getattr(request.app.state, "perfiles", None) or PerfilesVacios()
        perfil = await perfiles.obtener(sesion)
        if perfil is None:
            raise _denegar(request, 403, "La cuenta no tiene perfil en la aplicación.", Codigo.SIN_PERMISO)
        if not perfil.activo:
            raise _denegar(request, 403, "La cuenta está inactiva.", Codigo.CUENTA_INACTIVA)
        rol = rol_efectivo(perfil, sesion.aal)
        if rol is None:
            raise _denegar(
                request, 403, "La sesión no tiene rol efectivo: falta la verificación en dos pasos.", Codigo.SIN_PERMISO
            )
        if self.tipo == "roles" and rol not in self.roles:
            raise _denegar(request, 403, "Su rol no tiene permiso para esta operación.", Codigo.SIN_PERMISO, rol)
        return self._entregar(request, ContextoAcceso(sesion, rol, token))

    @staticmethod
    def _entregar(request: Request, contexto: ContextoAcceso) -> ContextoAcceso:
        request.state.contexto = contexto
        if contexto.rol is not None:
            request.state.rol = contexto.rol.value  # lo lee el registro de peticiones
        return contexto


def sesion_de(contexto: ContextoAcceso) -> Sesion:
    """Sesión validada de una ruta con política ``sesion``, ``cualquier_rol`` o ``roles`` (B-24).

    Si por error se llamara en una ruta pública (sin sesión), responde 401 en lugar de seguir sin usuario: nada se
    ejecuta en la base sin la identidad del usuario (``core/contexto_bd.py``).
    """
    if contexto.sesion is None:
        raise ErrorApi(401, "Falta el token de acceso (cabecera Authorization: Bearer).", Codigo.CREDENCIALES)
    return contexto.sesion


def acceso_publico() -> ParamDepends:
    return cast(ParamDepends, Depends(Politica("publico")))


def acceso_sesion() -> ParamDepends:
    return cast(ParamDepends, Depends(Politica("sesion")))


def acceso_cualquier_rol() -> ParamDepends:
    return cast(ParamDepends, Depends(Politica("cualquier_rol")))


def acceso_roles(*roles: Rol) -> ParamDepends:
    return cast(ParamDepends, Depends(Politica("roles", frozenset(roles))))


def politicas_de_ruta(ruta: BaseRoute | None) -> list[Politica]:
    """Políticas que CUENTAN como declaradas en una ruta.

    Regla (B-16): una política restrictiva (``sesion``, ``cualquier_rol`` o ``roles``) cuenta aunque venga dentro de
    una dependencia auxiliar, porque se ejecuta igual y solo puede restringir. La política ``publico`` cuenta SOLO si
    está declarada directamente en la ruta (``dependencies=[...]``, el ``APIRouter`` o un parámetro de la función): una
    ruta no puede quedar abierta por una declaración escondida en una dependencia auxiliar, que nadie vería al revisar
    la ruta. Si es lo único que hay, la ruta se considera sin declarar y se niega.
    """
    if not isinstance(ruta, APIRoute):
        return []
    encontradas: list[Politica] = []
    pendientes = [(dep, 1) for dep in ruta.dependant.dependencies]  # (dependencia, profundidad)
    while pendientes:
        dep, profundidad = pendientes.pop()
        if isinstance(dep.call, Politica) and (dep.call.tipo != "publico" or profundidad == 1):
            encontradas.append(dep.call)
        pendientes.extend((sub, profundidad + 1) for sub in dep.dependencies)
    return encontradas


async def guardia_negar_por_defecto(conexion: HTTPConnection) -> None:
    """Dependencia GLOBAL: si la ruta que se va a ejecutar no declara su acceso, responde 403.

    Recibe ``HTTPConnection`` (y no ``Request``) para que también valga en websockets (B-14): una ruta websocket nunca
    declara acceso (no es ``APIRoute``), así que se rechaza con el código 1008 en lugar de fallar por un error de tipo.
    """
    if not politicas_de_ruta(conexion.scope.get("route")):
        raise _denegar(
            conexion, 403, "La ruta no tiene reglas de acceso declaradas; se niega por defecto.", Codigo.SIN_PERMISO
        )


def rutas_sin_politica(app: FastAPI, permitidas: Collection[str] = RUTAS_DE_DOCUMENTACION) -> list[str]:
    """Rutas registradas que NO declaran acceso (vacía = bien). Las de documentación se permiten por nombre.

    Una declaración cuenta si está en la ruta o en su ``APIRouter(dependencies=...)``. Las dependencias que se pasan
    en ``include_router(dependencies=...)`` NO cuentan: es el mismo criterio con el que decide la guardia en
    ejecución (``scope["route"]`` es la ruta original), así la prueba y el servidor nunca discrepan.
    """
    faltan: list[str] = []
    for contexto in iter_route_contexts(app.routes):
        original = contexto.original_route
        ruta = contexto.path or "?"
        if isinstance(original, APIRoute):
            if not politicas_de_ruta(original):
                faltan.append(f"{sorted(contexto.methods or [])} {ruta}")
        elif ruta not in permitidas:
            faltan.append(f"{type(original).__name__} {ruta}")
    return faltan


def describir_permisos(app: FastAPI) -> list[tuple[str, str, str]]:
    """Matriz (método, ruta, acceso) de las rutas de la API; base de la prueba endpoint × rol (B-26)."""
    filas: list[tuple[str, str, str]] = []
    for contexto in iter_route_contexts(app.routes):
        original = contexto.original_route
        if isinstance(original, APIRoute):
            acceso = " + ".join(p.describir() for p in politicas_de_ruta(original)) or "SIN DECLARAR"
            filas.extend((metodo, contexto.path or "?", acceso) for metodo in sorted(contexto.methods or []))
    return sorted(filas, key=lambda f: (f[1], f[0]))
