"""Las plantillas de oficio en el almacén de archivos (``core/almacen.py``), depósito «plantillas»
(``supabase/30_proyectar_respuesta.sql:19-36``), siempre en nombre del usuario de la petición.

Hoy el almacén real de Storage no está conectado (B-34): en producción responde 503 y en las pruebas se usa la
simulación en memoria con las reglas del script 30.
"""

from __future__ import annotations

from control_entes.core.almacen import AlmacenArchivos, UsuarioAlmacen
from control_entes.modules.catalogos.dominio.modelos import DEPOSITO_PLANTILLAS, TIPO_DOCX


class PlantillasEnAlmacen:
    def __init__(self, almacen: AlmacenArchivos, usuario: UsuarioAlmacen) -> None:
        self._almacen = almacen
        self._usuario = usuario

    async def descargar(self, ruta: str) -> bytes | None:
        return await self._almacen.descargar(self._usuario, DEPOSITO_PLANTILLAS, ruta)

    async def subir(self, ruta: str, contenido: bytes) -> None:
        await self._almacen.subir(self._usuario, DEPOSITO_PLANTILLAS, ruta, contenido, TIPO_DOCX, reemplazar=True)

    async def listar(self, carpeta: str) -> list[str]:
        return await self._almacen.listar(self._usuario, DEPOSITO_PLANTILLAS, carpeta)
