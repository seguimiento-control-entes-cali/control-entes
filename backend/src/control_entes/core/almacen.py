"""Almacén de archivos (Storage) para los módulos (B-30 y B-34; DISENO_BACKEND §4.4).

En Supabase los archivos viven en depósitos de Storage y las políticas de ``storage.objects`` deciden quién lee y quién
escribe. El backend los sube y baja **con el token del usuario** para que esas políticas sigan decidiendo (DISENO §4.4).
Este archivo da el PUERTO y las piezas que no hablan con la red:

* ``AlmacenArchivos``: lo que un módulo puede pedirle al almacén (descargar, subir, listar una carpeta, borrar y crear
  un enlace temporal), siempre en nombre de un usuario (``UsuarioAlmacen``: la sesión validada, su rol efectivo y el
  token verificado de la petición, que el adaptador real reenvía tal cual);
* ``AlmacenNoConectado``: lo que instala ``main.crear_app`` mientras ``CE_ALMACEN_MODO`` siga en ``apagado`` (el valor
  por defecto). Responde 503 (``red``) a todo: el backend NO inventa archivos ni finge que guardó;
* ``AlmacenEnMemoria``: la SIMULACIÓN para pruebas y desarrollo. Copia las reglas de los depósitos y de sus políticas
  tal como las define el repositorio (``DEPOSITOS_SIMULADOS``): tamaño máximo, tipos de archivo admitidos, quién lee,
  quién escribe y quién borra. Un depósito que no está en la lista se NIEGA. Guarda los archivos en la memoria del
  proceso: se pierden al reiniciar y no se comparten entre copias.

El adaptador REAL (B-34) es ``core/almacen_supabase.py`` (``AlmacenSupabase``): habla con la API de Storage del
proyecto con la clave publicable y el token del usuario. Solo se enciende con ``CE_ALMACEN_MODO=supabase``; no hay
variable de entorno que encienda la memoria (así nunca llega a producción por error).

Límites de la simulación en memoria (dichos con claridad): la lectura del depósito «soportes» depende de FILAS de la
base (política ``soportes_read`` del script 46: admin, el PDF de un requerimiento o avance que la cuenta puede ver, o
el que subió ella misma, ``supabase/46_soportes_por_dependencia.sql:81-91``) y la memoria no ve la base: aquí la regla
es por rol (la del script 01, ``01_schema.sql:393-394``) más «el dueño lo ve». Las pruebas de integración usan otro
doble (``tests/integracion/storage_en_base_local.py``) que sí aplica las políticas reales de ``storage.objects`` en el
PostgreSQL de prueba. El texto exacto de los errores de Storage y cómo trata la sobrescritura y el borrado con las
políticas: por verificar en ``control-entes-prueba`` (B-43).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Final, Protocol, runtime_checkable

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.requests import HTTPConnection

from control_entes.core.errores import Codigo, respuesta_problema
from control_entes.core.permisos import ContextoAcceso, sesion_de
from control_entes.core.sesion import Rol, Sesion

TIPO_DOCX: Final = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
TIPO_PDF: Final = "application/pdf"


# Segmentos de letras ASCII, dígitos, punto, guion y guion bajo: lo que producen rutaSoporte, rutaPlantilla y las rutas
# de planes de la 3.0 (frontend/src/dominio/requerimientos.ts:208-215; oficio-respuesta.ts:368).
_SEGMENTO: Final = re.compile(r"^[A-Za-z0-9._-]{1,200}$")


def ruta_valida(ruta: str) -> bool:
    """Ruta de un archivo aceptable para el almacén: segmentos ``[A-Za-z0-9._-]``, sin ``.`` ni ``..`` y hasta 1024
    caracteres. Protege la dirección que arma el adaptador real (nada de ``?``, ``#``, ``%`` ni barras de más)."""
    if not ruta or len(ruta) > 1024:
        return False
    return all(_SEGMENTO.match(s) and s not in (".", "..") for s in ruta.split("/"))


class ErrorAlmacen(Exception):
    """Base de los errores del almacén (el mensaje es para el usuario)."""


class AlmacenNoDisponible(ErrorAlmacen):
    """No hay almacén conectado o no responde como se espera: 503."""


class AlmacenSinPermiso(ErrorAlmacen):
    """Las reglas del depósito niegan la operación a este usuario: 403."""


class ArchivoNoEncontrado(ErrorAlmacen):
    """El archivo no existe o las políticas no dejan verlo a este usuario: 404."""


class ArchivoDemasiadoGrande(ErrorAlmacen):
    """El archivo supera el tamaño máximo del depósito: 413."""


class TipoNoPermitido(ErrorAlmacen):
    """El tipo de archivo no está entre los admitidos por el depósito: 422."""


class ArchivoYaExiste(ErrorAlmacen):
    """Se pidió subir sin reemplazar y el archivo ya existe: 409."""


@dataclass(frozen=True, slots=True)
class UsuarioAlmacen:
    """En nombre de quién se pide: la sesión ya validada, su rol efectivo (``None`` = sin rol) y el token VERIFICADO
    de la petición (B-34). El token no se imprime ni se compara; el adaptador real lo exige (sin token, 403)."""

    sesion: Sesion
    rol: Rol | None
    token: str = field(default="", repr=False, compare=False)


def usuario_almacen(contexto: ContextoAcceso) -> UsuarioAlmacen:
    """El usuario de la petición para el almacén (para las rutas): sesión, rol y token verificado por ``core/permisos``.

    Sin sesión responde 401 (``sesion_de``): nada se pide a Storage sin la identidad del usuario."""
    return UsuarioAlmacen(sesion_de(contexto), contexto.rol, contexto.token or "")


class AlmacenArchivos(Protocol):
    async def descargar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bytes | None:
        """El contenido del archivo, o ``None`` si no existe (o las políticas no lo dejan ver)."""
        ...

    async def subir(
        self, usuario: UsuarioAlmacen, deposito: str, ruta: str, contenido: bytes, tipo: str, *, reemplazar: bool
    ) -> None: ...

    async def listar(self, usuario: UsuarioAlmacen, deposito: str, carpeta: str) -> list[str]:
        """Nombres (sin la carpeta) de lo que está directamente en ``carpeta``."""
        ...

    async def borrar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bool:
        """Borra el archivo. ``True`` si se borró; ``False`` si no existía o las políticas no dejan borrarlo (Storage no
        distingue los dos casos: ``remove`` devuelve la lista de lo que borró)."""
        ...

    async def enlace_temporal(self, usuario: UsuarioAlmacen, deposito: str, ruta: str, segundos: int) -> str:
        """Dirección firmada que vence en ``segundos`` (``createSignedUrl`` de la 3.0). ``ArchivoNoEncontrado`` si no
        existe o no se deja ver."""
        ...


@dataclass(frozen=True, slots=True)
class ObjetoListado:
    """Un archivo de una carpeta con su tamaño en bytes (``metadata.size`` de Storage; ``None`` si no viene)."""

    nombre: str
    tamano: int | None


@runtime_checkable
class ListadoConTamano(Protocol):
    """B-37: listar una carpeta con el TAMAÑO de cada archivo, en orden de nombre y con un tope (lo que necesita
    «Copias de seguridad»: ``list('', { limit: 20, sortBy: { column: 'name', order: 'desc' } })``,
    ``frontend/src/datos/supabase/index.ts:906-916``). Va aparte de ``AlmacenArchivos`` para no obligar a los dobles de
    prueba que ya existen; lo cumplen ``AlmacenSupabase``, ``AlmacenNoConectado`` y ``AlmacenEnMemoria``. Un almacén
    que no lo cumpla responde 503 en esa pantalla (``modules/sistema``)."""

    async def listar_con_tamano(
        self, usuario: UsuarioAlmacen, deposito: str, carpeta: str, *, limite: int, descendente: bool
    ) -> list[ObjetoListado]: ...


MENSAJE_NO_CONECTADO: Final = (
    "El almacenamiento de archivos todavía no está conectado al backend; intente de nuevo más tarde."
)
MENSAJE_SIN_PERMISO: Final = "No tiene permiso para esta operación sobre los archivos."
MENSAJE_NO_ENCONTRADO: Final = "El archivo no existe o no tiene permiso para verlo."


class AlmacenNoConectado:
    """Lo que instala ``main.crear_app`` con ``CE_ALMACEN_MODO=apagado``: 503 a todo, sin inventar nada."""

    async def descargar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bytes | None:
        raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)

    async def subir(
        self, usuario: UsuarioAlmacen, deposito: str, ruta: str, contenido: bytes, tipo: str, *, reemplazar: bool
    ) -> None:
        raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)

    async def listar(self, usuario: UsuarioAlmacen, deposito: str, carpeta: str) -> list[str]:
        raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)

    async def borrar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bool:
        raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)

    async def enlace_temporal(self, usuario: UsuarioAlmacen, deposito: str, ruta: str, segundos: int) -> str:
        raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)

    async def listar_con_tamano(
        self, usuario: UsuarioAlmacen, deposito: str, carpeta: str, *, limite: int, descendente: bool
    ) -> list[ObjetoListado]:
        raise AlmacenNoDisponible(MENSAJE_NO_CONECTADO)


@dataclass(frozen=True, slots=True)
class ReglasDeposito:
    """Configuración de un depósito y sus políticas, copiada del script que lo crea.

    ``dueno_lee``: además de ``leen``, quien subió el archivo lo puede leer (``owner = auth.uid()`` del script 46)."""

    tamano_maximo: int
    tipos_admitidos: frozenset[str]
    leen: frozenset[Rol]
    escriben: frozenset[Rol]
    borran: frozenset[Rol] = frozenset()
    dueno_lee: bool = False


TODOS_LOS_ROLES: Final = frozenset(Rol)

DEPOSITOS_SIMULADOS: Final[dict[str, ReglasDeposito]] = {
    # supabase/30_proyectar_respuesta.sql:19-21 (límite 5242880 bytes, solo .docx), :25-26 (plantillas_leer: cualquier
    # rol efectivo), :28-33 (plantillas_subir y plantillas_reemplazar: solo admin) y :35-36 (plantillas_borrar: admin).
    "plantillas": ReglasDeposito(
        tamano_maximo=5242880,
        tipos_admitidos=frozenset({TIPO_DOCX}),
        leen=TODOS_LOS_ROLES,
        escriben=frozenset({Rol.ADMIN}),
        borran=frozenset({Rol.ADMIN}),
    ),
    # supabase/01_schema.sql:389-391 (privado, 10485760 bytes, solo PDF) y :395-396 (soportes_ins: admin, secretario y
    # enlace). soportes_ins_pm (13:390-392, Control Interno en pm/) quedó cerrada con «with check (false)» por el
    # script 39 (39:117-118). NINGÚN script crea una política de BORRADO para «soportes» (búsqueda de «on
    # storage.objects» en supabase/0*-4*.sql, 7-dic-2026): nadie borra. Lectura: el script 46 la limita a admin, al PDF
    # de un registro visible o al dueño (46:81-91); aquí, por rol para admin y «el dueño lo ve» para los demás
    # (la parte «PDF de un registro visible» necesita la base: ver el docstring del módulo).
    "soportes": ReglasDeposito(
        tamano_maximo=10485760,
        tipos_admitidos=frozenset({TIPO_PDF}),
        leen=frozenset({Rol.ADMIN}),
        escriben=frozenset({Rol.ADMIN, Rol.SECRETARIO, Rol.ENLACE}),
        borran=frozenset(),
        dueno_lee=True,
    ),
    # B-36 parte 3. supabase/20_norma_cgsc_y_memoria.sql:154-161 (privado, 52428800 bytes, PDF, Excel, Word y CSV),
    # :163-164 (archivo_leer: admin, alcalde, control interno), :166-167 (archivo_subir: admin, control interno) y
    # :169-170 (archivo_borrar: admin); 29_planes_importa_dependencia.sql:127-133 (secretario y enlace suben en la
    # carpeta de un plan y leen lo que ellos registraron). Aquí la parte de la dependencia se simplifica a «sube» y
    # «el dueño lo ve» (la memoria no ve la base: ver el docstring del módulo).
    "archivo": ReglasDeposito(
        tamano_maximo=52428800,
        tipos_admitidos=frozenset(
            {
                TIPO_PDF,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "application/vnd.ms-excel",
                TIPO_DOCX,
                "text/csv",
            }
        ),
        leen=frozenset({Rol.ADMIN, Rol.ALCALDE, Rol.CONTROL_INTERNO}),
        escriben=frozenset({Rol.ADMIN, Rol.CONTROL_INTERNO, Rol.SECRETARIO, Rol.ENLACE}),
        borran=frozenset({Rol.ADMIN}),
        dueno_lee=True,
    ),
    # B-37 · supabase/17_respaldos_y_monitoreo.sql:18-19: privado, 52428800 bytes, gzip o JSON; respaldos_leer
    # (:22-23): solo admin. Escribir y borrar lo hace solo la función «respaldo» con la llave de servicio (:24): la
    # app no escribe (aquí, nadie escribe; las pruebas siembran con ``sembrar``).
    "respaldos": ReglasDeposito(
        tamano_maximo=52428800,
        tipos_admitidos=frozenset({"application/gzip", "application/json"}),
        leen=frozenset({Rol.ADMIN}),
        escriben=frozenset(),
    ),
}


@dataclass(frozen=True, slots=True)
class _Guardado:
    contenido: bytes
    tipo: str
    dueno: str


class AlmacenEnMemoria:
    """SIMULACIÓN local de Storage (solo pruebas y desarrollo): reglas de ``DEPOSITOS_SIMULADOS``."""

    def __init__(self, depositos: dict[str, ReglasDeposito] | None = None) -> None:
        self._depositos = dict(DEPOSITOS_SIMULADOS if depositos is None else depositos)
        self._archivos: dict[tuple[str, str], _Guardado] = {}

    def _reglas(self, deposito: str) -> ReglasDeposito:
        reglas = self._depositos.get(deposito)
        if reglas is None:
            raise AlmacenSinPermiso("El depósito pedido no existe o no está permitido.")
        return reglas

    def _exigir(self, usuario: UsuarioAlmacen, roles: frozenset[Rol]) -> None:
        if usuario.rol is None or usuario.rol not in roles:
            raise AlmacenSinPermiso(MENSAJE_SIN_PERMISO)

    def _puede_leer(self, usuario: UsuarioAlmacen, reglas: ReglasDeposito, guardado: _Guardado | None) -> bool:
        if usuario.rol is None:
            return False
        if usuario.rol in reglas.leen:
            return True
        return reglas.dueno_lee and guardado is not None and guardado.dueno == usuario.sesion.sub

    async def descargar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bytes | None:
        reglas = self._reglas(deposito)
        if usuario.rol is None:
            raise AlmacenSinPermiso(MENSAJE_SIN_PERMISO)
        guardado = self._archivos.get((deposito, ruta))
        # Como en Storage, lo que las políticas no dejan ver se trata como inexistente.
        return guardado.contenido if guardado and self._puede_leer(usuario, reglas, guardado) else None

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
        self._archivos[(deposito, ruta)] = _Guardado(bytes(contenido), tipo, usuario.sesion.sub)

    async def listar(self, usuario: UsuarioAlmacen, deposito: str, carpeta: str) -> list[str]:
        reglas = self._reglas(deposito)
        if usuario.rol is None:
            raise AlmacenSinPermiso(MENSAJE_SIN_PERMISO)
        prefijo = carpeta.rstrip("/") + "/"
        nombres = (
            r[len(prefijo) :]
            for (d, r), g in self._archivos.items()
            if d == deposito and r.startswith(prefijo) and self._puede_leer(usuario, reglas, g)
        )
        return sorted(n for n in nombres if n and "/" not in n)

    async def borrar(self, usuario: UsuarioAlmacen, deposito: str, ruta: str) -> bool:
        reglas = self._reglas(deposito)
        if usuario.rol is None or usuario.rol not in reglas.borran or (deposito, ruta) not in self._archivos:
            return False  # como ``remove`` de Storage: lo que no se puede borrar simplemente no aparece como borrado
        del self._archivos[(deposito, ruta)]
        return True

    async def enlace_temporal(self, usuario: UsuarioAlmacen, deposito: str, ruta: str, segundos: int) -> str:
        reglas = self._reglas(deposito)
        if usuario.rol is None:
            raise AlmacenSinPermiso(MENSAJE_SIN_PERMISO)
        guardado = self._archivos.get((deposito, ruta))
        if guardado is None or not self._puede_leer(usuario, reglas, guardado):
            raise ArchivoNoEncontrado(MENSAJE_NO_ENCONTRADO)
        return f"memoria://{deposito}/{ruta}?vence_en={segundos}"

    async def listar_con_tamano(
        self, usuario: UsuarioAlmacen, deposito: str, carpeta: str, *, limite: int, descendente: bool
    ) -> list[ObjetoListado]:
        reglas = self._reglas(deposito)
        if usuario.rol is None:
            raise AlmacenSinPermiso(MENSAJE_SIN_PERMISO)
        prefijo = carpeta.strip("/") + "/" if carpeta.strip("/") else ""
        objetos = [
            ObjetoListado(r[len(prefijo) :], len(g.contenido))
            for (d, r), g in self._archivos.items()
            if d == deposito
            and r.startswith(prefijo)
            and "/" not in r[len(prefijo) :]
            and self._puede_leer(usuario, reglas, g)
        ]
        return sorted(objetos, key=lambda o: o.nombre, reverse=descendente)[: max(limite, 0)]

    def sembrar(self, deposito: str, ruta: str, contenido: bytes, tipo: str, dueno: str = "") -> None:
        """Para las pruebas: guarda un archivo SIN revisar reglas (lo que haría la llave de servicio, p. ej. la copia
        de seguridad que sube la función «respaldo»)."""
        self._archivos[(deposito, ruta)] = _Guardado(bytes(contenido), tipo, dueno)

    def contiene(self, deposito: str, ruta: str) -> bool:
        """Para las pruebas: si el archivo sigue guardado (sin revisar permisos)."""
        return (deposito, ruta) in self._archivos


def almacen_de_la_app(conexion: HTTPConnection) -> AlmacenArchivos:
    """El almacén que instaló ``main.crear_app`` (o inyectó una prueba)."""
    almacen: AlmacenArchivos = conexion.app.state.almacen
    return almacen


_ESTADOS: Final[tuple[tuple[type[ErrorAlmacen], int, Codigo], ...]] = (
    (AlmacenNoDisponible, 503, Codigo.RED),
    (AlmacenSinPermiso, 403, Codigo.SIN_PERMISO),
    (ArchivoNoEncontrado, 404, Codigo.NO_ENCONTRADO),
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
