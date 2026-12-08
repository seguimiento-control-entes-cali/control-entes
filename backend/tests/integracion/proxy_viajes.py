"""Proxy TCP de PRUEBA que cuenta las idas y vueltas («viajes») entre el backend y PostgreSQL (RS-1, 8-dic-2026).

Se pone entre el pool del backend y el PostgreSQL local y reenvía los bytes sin tocarlos. Cuenta un VIAJE cada vez que
el cliente (asyncpg) vuelve a enviar datos DESPUÉS de haber recibido algo del servidor: es el momento en que el backend
tuvo que esperar una respuesta para seguir. Así se mide lo que de verdad cuesta latencia de red, sin suponer cómo
asyncpg arma los mensajes (por ejemplo: con ``statement_cache_size=0`` cada consulta con resultados es preparar +
ejecutar, DOS viajes: ``asyncpg/connection.py`` ``_get_statement`` → ``protocol.prepare`` y luego ``bind_execute``,
``asyncpg/protocol/protocol.pyx`` ``prepare`` y ``bind_execute``, cada uno con su propia espera; un ``execute`` sin
parámetros es el protocolo simple, UN viaje: ``connection.py`` ``execute`` → ``protocol.query``).

Opcional: ``retardo_s`` agrega una espera fija a cada envío en cada sentido (simula la red entre el servidor del backend
y Supabase) para medir cuánto tarda una petición con latencia; solo para mediciones, nunca en la batería normal.

Solo para pruebas: escucha en 127.0.0.1 y en un puerto libre que elige el sistema.
"""

from __future__ import annotations

import asyncio
import contextlib
from dataclasses import dataclass, field


@dataclass
class _Sentido:
    ultimo: str = "s"  # quién habló por última vez en esta conexión: «c» cliente, «s» servidor


@dataclass
class ProxyQueCuentaViajes:
    destino_host: str
    destino_puerto: int
    retardo_s: float = 0.0
    viajes: int = 0
    _servidor: asyncio.Server | None = None
    _tareas: set[asyncio.Task[None]] = field(default_factory=set)

    async def abrir(self) -> int:
        self._servidor = await asyncio.start_server(self._atender, "127.0.0.1", 0)
        return int(self._servidor.sockets[0].getsockname()[1])

    def reiniciar(self) -> None:
        self.viajes = 0

    async def cerrar(self) -> None:
        if self._servidor is not None:
            self._servidor.close()
        for tarea in list(self._tareas):
            tarea.cancel()
        await asyncio.gather(*self._tareas, return_exceptions=True)
        if self._servidor is not None:
            with contextlib.suppress(Exception):
                await self._servidor.wait_closed()

    async def _atender(self, lector_c: asyncio.StreamReader, escritor_c: asyncio.StreamWriter) -> None:
        lector_s, escritor_s = await asyncio.open_connection(self.destino_host, self.destino_puerto)
        sentido = _Sentido()
        hacia_servidor = asyncio.ensure_future(self._bombear(lector_c, escritor_s, sentido, "c"))
        hacia_cliente = asyncio.ensure_future(self._bombear(lector_s, escritor_c, sentido, "s"))
        for tarea in (hacia_servidor, hacia_cliente):
            self._tareas.add(tarea)
            tarea.add_done_callback(self._tareas.discard)
        await asyncio.wait({hacia_servidor, hacia_cliente}, return_when=asyncio.FIRST_COMPLETED)
        for tarea in (hacia_servidor, hacia_cliente):
            tarea.cancel()
        for escritor in (escritor_c, escritor_s):
            with contextlib.suppress(Exception):
                escritor.close()

    async def _bombear(
        self, lector: asyncio.StreamReader, escritor: asyncio.StreamWriter, sentido: _Sentido, quien: str
    ) -> None:
        with contextlib.suppress(ConnectionError, asyncio.IncompleteReadError):
            while True:
                datos = await lector.read(65536)
                if not datos:
                    return
                if quien == "c" and sentido.ultimo != "c":
                    self.viajes += 1  # el cliente vuelve a hablar después de una respuesta: un viaje más
                sentido.ultimo = quien
                if self.retardo_s:
                    await asyncio.sleep(self.retardo_s)
                escritor.write(datos)
                await escritor.drain()
