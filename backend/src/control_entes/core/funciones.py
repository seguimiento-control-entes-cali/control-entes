"""Funciones del servidor (Edge Functions de Supabase) para los módulos ``sistema`` y ``cuentas`` (B-37; DISENO_BACKEND
§4.3 y §19).

Las tareas que necesitan la llave de servicio (crear cuentas, copias de seguridad, enviar el resumen de prueba, ver la
vista previa del aviso diario) viven hoy en cuatro Edge Functions (``supabase/functions/``). El backend NO recibe la
llave de servicio (``core/config.py`` la rechaza): REENVÍA la petición a la función con el token del propio usuario, y
la función decide por sí misma quién es y qué puede hacer (``admin.auth.getUser(jwt)``, perfil admin activo y
``aal2``: ``gestion-cuentas/index.ts:61-69``, ``respaldo/index.ts:71-84``, ``resumen-semanal/index.ts:121-138``,
``avisos-planes/index.ts:55-70``).

Este archivo da el PUERTO y lo que no habla con la red:

* ``FuncionesServidor``: lo único que un módulo puede pedir: ``invocar(usuario, nombre, cuerpo)`` con uno de los cuatro
  nombres de ``FUNCIONES_PERMITIDAS`` y un cuerpo JSON; devuelve el objeto JSON que respondió la función;
* ``FuncionesNoConectadas``: lo que instala ``main.crear_app`` mientras ``CE_FUNCIONES_MODO`` siga en ``apagado`` (el
  valor por defecto): 503 a todo, sin inventar respuestas;
* el adaptador REAL es ``core/funciones_supabase.py`` (``FuncionesSupabase``).

NUNCA se envía la cabecera ``x-cron-clave`` (la clave ``RESUMEN_CLAVE`` de las tareas programadas): el backend no la
conoce ni la acepta del cliente. Las cuatro funciones, sin esa cabecera, solo atienden a una persona con sesión y en el
modo para personas (prueba, vista previa o copia manual). Detalle en ``docs/backend/B37_SISTEMA_CUENTAS.md``.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any, Final, Protocol

from starlette.requests import HTTPConnection

from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.permisos import ContextoAcceso, sesion_de
from control_entes.core.sesion import Rol, Sesion

# Las cinco funciones de supabase/functions/. Otro nombre no se pide nunca (falla cerrada).
FUNCIONES_PERMITIDAS: Final[frozenset[str]] = frozenset(
    {"gestion-cuentas", "respaldo", "resumen-semanal", "avisos-planes", "avisos-requerimientos"}
)

MENSAJE_NO_CONECTADAS: Final = (
    "Las funciones del servidor todavía no están conectadas al backend; intente de nuevo más tarde."
)
MENSAJE_SIN_RESPUESTA: Final = "La función del servidor no respondió; intente de nuevo en unos minutos."
MENSAJE_SIN_PERMISO: Final = "No tiene permiso para esta operación."


@dataclass(frozen=True, slots=True)
class UsuarioFunciones:
    """En nombre de quién se llama: la sesión validada, su rol efectivo y el token VERIFICADO de la petición. El token
    no se imprime ni se compara; el adaptador real lo exige (sin token o sin rol, 403 sin llamar a nadie)."""

    sesion: Sesion
    rol: Rol | None
    token: str = field(default="", repr=False, compare=False)


def usuario_funciones(contexto: ContextoAcceso) -> UsuarioFunciones:
    """El usuario de la petición (para las rutas). Sin sesión responde 401 (``sesion_de``)."""
    return UsuarioFunciones(sesion_de(contexto), contexto.rol, contexto.token or "")


class FuncionesServidor(Protocol):
    async def invocar(self, usuario: UsuarioFunciones, nombre: str, cuerpo: Mapping[str, Any]) -> dict[str, Any]:
        """El objeto JSON que respondió la función (estado 2xx). Los rechazos y fallas llegan como ``ErrorApi``."""
        ...


class FuncionesNoConectadas:
    """Lo que instala ``main.crear_app`` con ``CE_FUNCIONES_MODO=apagado``: 503 a todo, sin inventar nada."""

    async def invocar(self, usuario: UsuarioFunciones, nombre: str, cuerpo: Mapping[str, Any]) -> dict[str, Any]:
        raise ErrorApi(503, MENSAJE_NO_CONECTADAS, Codigo.RED, {"Retry-After": "5"})


def funciones_de_la_app(conexion: HTTPConnection) -> FuncionesServidor:
    """Las funciones que instaló ``main.crear_app`` (o inyectó una prueba)."""
    funciones: FuncionesServidor = conexion.app.state.funciones
    return funciones
