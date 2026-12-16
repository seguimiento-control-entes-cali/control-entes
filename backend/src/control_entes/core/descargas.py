"""Registro de descargas en la base (B-51): ``public.registrar_descarga`` (``supabase/53_registro_descargas.sql:136``).

La función corre con los permisos de quien llama (``security invoker``): comprueba en ``storage.objects`` que la
cuenta puede ver el archivo y deja la fila en ``public.descargas`` (auditada). Va en su propia transacción corta, ANTES
de pedir el archivo a Storage (sin llamadas de red dentro de una transacción, DISENO_BACKEND §6). Si el registro
falla, no se entrega el archivo, igual que en la 3.0.
"""

from __future__ import annotations

from typing import Final

import asyncpg

from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.shared.errores import DatosRechazados, SinPermiso

_SQL: Final = "select public.registrar_descarga($1::text, $2::text)"
_SIN_ACCESO: Final = "No tiene acceso a ese archivo"  # 53:151
_SIN_CUENTA: Final = "Sesión no válida o cuenta inactiva"  # 53:142
MENSAJE_SIN_REGISTRO: Final = "No se pudo registrar la descarga y por eso no se entregó el archivo."


class RegistroDescargasBd:
    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def registrar(self, deposito: str, ruta: str) -> bool:
        try:
            async with self._transacciones.abrir() as bd:
                await bd.fetchval(_SQL, deposito, ruta)
        except asyncpg.InsufficientPrivilegeError as exc:
            mensaje = exc.message or ""
            if mensaje.startswith(_SIN_ACCESO):
                return False
            if mensaje.startswith(_SIN_CUENTA):
                raise SinPermiso(mensaje) from exc
            raise  # otro permiso negado: lo responde core/bd.py (403 genérico)
        except (asyncpg.InvalidParameterValueError, asyncpg.UndefinedFunctionError) as exc:
            raise DatosRechazados(MENSAJE_SIN_REGISTRO) from exc
        return True
