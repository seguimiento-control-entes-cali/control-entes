"""Almacén de archivos (Storage) para los módulos (B-30; DISENO_BACKEND §4.4). HOY SOLO SIMULADO EN LOCAL.

En Supabase los archivos viven en depósitos de Storage y las políticas de ``storage.objects`` deciden quién lee y quién
escribe. El diseño pide que el backend los suba y baje **con el token del usuario** para que esas políticas sigan
decidiendo (DISENO §4.4); ese adaptador real es el paso **B-34** (``archivo``) y todavía NO existe. Este archivo da:

* ``AlmacenArchivos``: lo que un módulo puede pedirle al almacén (descargar, subir, listar una carpeta), siempre en
  nombre de un usuario (``UsuarioAlmacen``: la sesión validada y su rol efectivo);
* ``AlmacenNoConectado``: el de producción mientras no exista B-34. Responde 503 (``red``) a todo: el backend NO
  inventa archivos ni finge que guardó;
* ``AlmacenEnMemoria``: la SIMULACIÓN para pruebas y desarrollo. Copia las reglas del depósito y de sus políticas tal
  como las define el repositorio (``DEPOSITOS_SIMULADOS``; hoy solo «plantillas»,
  ``supabase/30_proyectar_respuesta.sql``
  líneas 19-36): tamaño máximo, tipos de archivo admitidos, quién lee y quién escribe. Un depósito que no está en la
  lista se NIEGA. Guarda los archivos en la memoria del proceso: se pierden al reiniciar y no se comparten entre copias.

Límites de la simulación (por verificar en ``control-entes-prueba``, B-43): el texto exacto de los errores de Storage,
las rutas de su API y cómo trata la sobrescritura con ``x-upsert`` y las políticas a la vez.
``main.crear_app`` instala ``AlmacenNoConectado`` salvo que una prueba inyecte otro; no hay variable de entorno que
encienda la memoria (así nunca llega a producción por error).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Protocol

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.requests import HTTPConnection

from control_entes.core.errores import Codigo, respuesta_problema
from control_entes.core.sesion import Rol, Sesion

TIPO_DOCX: Final = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


class ErrorAlmacen(Exception):
    """Base de los errores del almacén (el mensaje es para el usuario)."""


class AlmacenNoDisponible(ErrorAlmacen):
    """No hay almacén conectado (B-34 pendiente) o no responde: 503."""


class AlmacenSinPermiso(ErrorAlmacen):
    """Las reglas del depósito niegan la operación a este rol: 403."""


class ArchivoDemasiadoGrande(ErrorAlmacen):
    """El archivo supera el tamaño máximo del depósito: 413."""


class TipoNoPermitido(ErrorAlmacen):
    """El tipo de archivo no está entre los admitidos por el depósito: 422."""


class ArchivoYaExiste(ErrorAlmacen):
    """Se pidió subir sin reemplazar y el archivo ya existe: 409."""


@dataclass(frozen=True, slots=True)
class UsuarioAlmacen:
    """En nombre de quién se pide: la sesión ya validada y su rol efectivo (``None`` = sin rol)."""

    sesion: Sesion
    rol: Rol | None


class AlmacenArchivos(Protocol):
    async def descargar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bytes | None:
        """El contenido del archivo, o ``None`` si no existe."""
        ...

    async def subir(
        self, usuario: UsuarioAlmacen, deposito: str, ruta: str, contenido: bytes, tipo: str, *, reemplazar: bool
    ) -> None: ...

    async def listar(self, usuario: UsuarioAlmacen, deposito: str, carpeta: str) -> list[str]:
        """Nombres (sin la carpeta) de los archivos que están directamente en ``carpeta``."""
        ...


MENSAJE_NO_CONECTADO: Final = (
    "El almacenamiento de archivos todavía no está conectado al backend; intente de nuevo más tarde."
)


class AlmacenNoConectado:
    """Producción mientras no exista el adaptador real (B-34): 503 a todo, sin inventar nada."""

    async def descargar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bytes | None:
        raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)

    async def subir(
        self, usuario: UsuarioAlmacen, deposito: str, ruta: str, contenido: bytes, tipo: str, *, reemplazar: bool
    ) -> None:
        raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)

    async def listar(self, usuario: UsuarioAlmacen, deposito: str, carpeta: str) -> list[str]:
        raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)


@dataclass(frozen=True, slots=True)
class ReglasDeposito:
    """Configuración de un depósito y sus políticas, copiada del script que lo crea."""

    tamano_maximo: int
    tipos_admitidos: frozenset[str]
    leen: frozenset[Rol]
    escriben: frozenset[Rol]


TODOS_LOS_ROLES: Final = frozenset(Rol)

# supabase/30_proyectar_respuesta.sql:19-21 (límite 5242880 bytes, solo .docx), :25-26 (plantillas_leer: cualquier
# rol efectivo) y :28-36 (plantillas_subir, plantillas_reemplazar y plantillas_borrar: solo admin).
DEPOSITOS_SIMULADOS: Final[dict[str, ReglasDeposito]] = {
    "plantillas": ReglasDeposito(
        tamano_maximo=5242880,
        tipos_admitidos=frozenset({TIPO_DOCX}),
        leen=TODOS_LOS_ROLES,
        escriben=frozenset({Rol.ADMIN}),
    ),
}


class AlmacenEnMemoria:
    """SIMULACIÓN local de Storage (solo pruebas y desarrollo): reglas de ``DEPOSITOS_SIMULADOS``."""

    def __init__(self, depositos: dict[str, ReglasDeposito] | None = None) -> None:
        self._depositos = dict(DEPOSITOS_SIMULADOS if depositos is None else depositos)
        self._archivos: dict[tuple[str, str], tuple[bytes, str]] = {}

    def _reglas(self, deposito: str) -> ReglasDeposito:
        reglas = self._depositos.get(deposito)
        if reglas is None:
            raise AlmacenSinPermiso("El depósito pedido no existe o no está permitido.")
        return reglas

    def _exigir(self, usuario: UsuarioAlmacen, roles: frozenset[Rol]) -> None:
        if usuario.rol is None or usuario.rol not in roles:
            raise AlmacenSinPermiso("No tiene permiso para esta operación sobre los archivos.")

    async def descargar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bytes | None:
        self._exigir(usuario, self._reglas(deposito).leen)
        guardado = self._archivos.get((deposito, ruta))
        return guardado[0] if guardado else None

    async def subir(
        self, usuario: UsuarioAlmacen, deposito: str, ruta: str, contenido: bytes, tipo: str, *, reemplazar: bool
    ) -> None:
        reglas = self._reglas(deposito)
        self._exigir(usuario, reglas.escriben)
        if tipo not in reglas.tipos_admitidos:
            raise TipoNoPermitido("Ese tipo de archivo no se admite en este depósito.")
        if len(contenido) > reglas.tamano_maximo:
            raise ArchivoDemasiadoGrande("El archivo supera el tamaño máximo permitido.")
        if not reemplazar and (deposito, ruta) in self._archivos:
            raise ArchivoYaExiste("Ya existe un archivo con ese nombre.")
        self._archivos[(deposito, ruta)] = (bytes(contenido), tipo)

    async def listar(self, usuario: UsuarioAlmacen, deposito: str, carpeta: str) -> list[str]:
        self._exigir(usuario, self._reglas(deposito).leen)
        prefijo = carpeta.rstrip("/") + "/"
        nombres = (r[len(prefijo) :] for (d, r) in self._archivos if d == deposito and r.startswith(prefijo))
        return sorted(n for n in nombres if n and "/" not in n)


def almacen_de_la_app(conexion: HTTPConnection) -> AlmacenArchivos:
    """El almacén que instaló ``main.crear_app`` (o inyectó una prueba)."""
    almacen: AlmacenArchivos = conexion.app.state.almacen
    return almacen


_ESTADOS: Final[tuple[tuple[type[ErrorAlmacen], int, Codigo], ...]] = (
    (AlmacenNoDisponible, 503, Codigo.RED),
    (AlmacenSinPermiso, 403, Codigo.SIN_PERMISO),
    (ArchivoDemasiadoGrande, 413, Codigo.DATOS_INVALIDOS),
    (TipoNoPermitido, 422, Codigo.DATOS_INVALIDOS),
    (ArchivoYaExiste, 409, Codigo.CONFLICTO),
)


async def _manejar_error_almacen(request: Request, exc: Exception) -> JSONResponse:
    estado, codigo = next(((e, c) for tipo, e, c in _ESTADOS if isinstance(exc, tipo)), (503, Codigo.RED))
    cabeceras = {"Retry-After": "5"} if estado == 503 else None
    return respuesta_problema(request, estado, str(exc), codigo, cabeceras)


def registrar_manejadores_almacen(app: FastAPI) -> None:
    app.add_exception_handler(ErrorAlmacen, _manejar_error_almacen)
