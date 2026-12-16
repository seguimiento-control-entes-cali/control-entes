"""Los archivos de ``planes`` en el almacén (``core/almacen.py``), SIEMPRE en nombre del usuario de la petición: con
``CE_ALMACEN_MODO=supabase`` es Storage con su token (B-34), así que el dueño del archivo es esa cuenta (lo que exige el
script 47 para el PDF del avance; por verificar en B-43).

* «soportes» (PDF de los avances): subir con ``soportes_ins`` (``01_schema.sql:395-396``; secretario y enlace en este
  módulo); leer con ``soportes_read`` (``46:81-91``); NINGÚN script crea una política de borrado (DISENO_BACKEND §18.2).
* «archivo» (archivo documental): subir con ``archivo_subir`` (``20:166-167``: admin y control interno) y
  ``archivo_subir_dep`` (``29:127-129``: secretario y enlace, primera carpeta = un plan visible); leer con
  ``archivo_leer`` (``20:163-164``) y ``archivo_leer_dep`` (``29:131-133``); borrar con ``archivo_borrar``
  (``20:169-170``: solo admin).

Borrado compensatorio: si el registro no queda, se intenta borrar lo subido (como la 3.0, ``supabase/index.ts:678-681``
y :751-754). Si no se puede (soportes: nunca; archivo: si no es admin), queda anotado en el registro técnico con el
depósito y la ruta: en «soportes» completa (``pm/<plan>/<acción>_<hora>.pdf``, solo ids); en «archivo» SIN el nombre
del archivo (``<plan>/<año>/…``), porque el nombre lo escribe la persona y podría llevar datos personales.
"""

from __future__ import annotations

import logging

from control_entes.core.almacen import AlmacenArchivos, AlmacenNoDisponible, ErrorAlmacen, UsuarioAlmacen
from control_entes.core.registro import registrar
from control_entes.modules.planes.dominio.avances_documentos import MENSAJE_PURGA_INCOMPLETA, Deposito


def ruta_para_registro(deposito: Deposito, ruta: str) -> str:
    """La ruta que se puede escribir en el registro técnico (ver el docstring del módulo)."""
    if deposito == "soportes":
        return ruta
    return "/".join(ruta.split("/")[:2]) + "/…"


class ArchivosDePlanes:
    def __init__(self, almacen: AlmacenArchivos, usuario: UsuarioAlmacen) -> None:
        self._almacen = almacen
        self._usuario = usuario

    async def subir(self, deposito: Deposito, ruta: str, contenido: bytes, tipo: str) -> None:
        await self._almacen.subir(self._usuario, deposito, ruta, contenido, tipo, reemplazar=False)

    async def descartar(self, deposito: Deposito, ruta: str) -> bool:
        try:
            borrado = await self._almacen.borrar(self._usuario, deposito, ruta)
        except ErrorAlmacen:
            borrado = False
        if not borrado:
            self._anotar_sin_borrar(deposito, ruta)
        return borrado

    async def borrar_purgado(self, deposito: Deposito, ruta: str) -> None:
        try:
            borrado = await self._almacen.borrar(self._usuario, deposito, ruta)
        except ErrorAlmacen as exc:
            self._anotar_sin_borrar(deposito, ruta)
            raise AlmacenNoDisponible(MENSAJE_PURGA_INCOMPLETA) from exc
        if not borrado:  # el archivo ya no estaba: la purga quedó completa, pero se deja anotado
            self._anotar_sin_borrar(deposito, ruta)

    def _anotar_sin_borrar(self, deposito: Deposito, ruta: str) -> None:
        registrar(
            logging.WARNING,
            "archivo_de_planes_sin_borrar",
            deposito=deposito,
            ruta=ruta_para_registro(deposito, ruta),
        )

    async def descargar(self, deposito: Deposito, ruta: str) -> bytes | None:
        return await self._almacen.descargar(self._usuario, deposito, ruta)
