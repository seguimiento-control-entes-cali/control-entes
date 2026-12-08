"""Los PDF de soporte en el almacén de archivos (``core/almacen.py``), depósito «soportes»
(``supabase/01_schema.sql:389-396``; lectura del script 46), siempre en nombre del usuario de la petición: con
``CE_ALMACEN_MODO=supabase`` es Storage con el token del usuario (B-34), así que el dueño del archivo es esa cuenta
(lo que exige el script 47; por verificar en B-43).
"""

from __future__ import annotations

import logging

from control_entes.core.almacen import AlmacenArchivos, ErrorAlmacen, UsuarioAlmacen
from control_entes.core.registro import registrar
from control_entes.modules.requerimientos.dominio.modelos import DEPOSITO_SOPORTES, SEGUNDOS_ENLACE, TIPO_PDF


class SoportesEnAlmacen:
    def __init__(self, almacen: AlmacenArchivos, usuario: UsuarioAlmacen) -> None:
        self._almacen = almacen
        self._usuario = usuario

    async def subir(self, ruta: str, contenido: bytes) -> None:
        await self._almacen.subir(self._usuario, DEPOSITO_SOPORTES, ruta, contenido, TIPO_PDF, reemplazar=False)

    async def descartar(self, ruta: str) -> bool:
        try:
            borrado = await self._almacen.borrar(self._usuario, DEPOSITO_SOPORTES, ruta)
        except ErrorAlmacen:
            borrado = False
        if not borrado:
            # La ruta es <vigencia>/<radicado>_<hora>.pdf: el radicado es un número administrativo, no un dato personal.
            # Queda anotada para que quien administre el depósito pueda retirarla (no hay política de borrado).
            registrar(logging.WARNING, "soporte_sin_borrar", deposito=DEPOSITO_SOPORTES, ruta=ruta)
        return borrado

    async def enlace(self, ruta: str) -> str:
        return await self._almacen.enlace_temporal(self._usuario, DEPOSITO_SOPORTES, ruta, SEGUNDOS_ENLACE)
