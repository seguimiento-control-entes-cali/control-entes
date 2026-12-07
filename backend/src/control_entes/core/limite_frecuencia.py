"""Límite de frecuencia POR COPIA del backend (B-25; DISENO_BACKEND §6 y §8, PREGUNTAS_ABIERTAS P-10).

Para operaciones caras que cualquiera puede pedir, como ``verificar_cadena_auditoria()``, que recorre TODA la tabla
``audit_log`` (``supabase/01_schema.sql:260``) mientras las escrituras auditadas se ponen en fila en el candado global
``pg_advisory_xact_lock(727001)`` (``01:188``). Dos barreras:

* por usuario: como máximo una vez cada ``intervalo_s`` segundos (cuenta desde que EMPIEZA la operación);
* por copia: como máximo ``simultaneas`` a la vez, de todos los usuarios juntos.

El estado vive en la memoria del proceso: con varias copias el límite real es por copia (P-10 recomienda empezar así y
agregar un almacén compartido solo si la prueba de carga lo pide). La tabla de usuarios tiene tope (``max_claves``): al
llenarse se borran las entradas vencidas y, si aún falta espacio, las más antiguas.
"""

from __future__ import annotations

import math
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Final

MAXIMO_CLAVES_POR_DEFECTO: Final = 10_000


class Limitado(Exception):
    """Se superó el límite; ``espera_s`` es cuántos segundos (enteros, al menos 1) conviene esperar."""

    def __init__(self, espera_s: int, motivo: str) -> None:
        super().__init__(motivo)
        self.espera_s = espera_s
        self.motivo = motivo


class LimitadorFrecuencia:
    """Una operación por usuario cada ``intervalo_s`` y ``simultaneas`` a la vez en esta copia."""

    def __init__(
        self,
        intervalo_s: float,
        simultaneas: int,
        *,
        max_claves: int = MAXIMO_CLAVES_POR_DEFECTO,
        reloj: Callable[[], float] = time.monotonic,
    ) -> None:
        if intervalo_s <= 0 or simultaneas < 1 or max_claves < 1:
            raise ValueError("intervalo_s > 0, simultaneas >= 1 y max_claves >= 1")
        self._intervalo = intervalo_s
        self._simultaneas = simultaneas
        self._max_claves = max_claves
        self._reloj = reloj
        self._ultimo: dict[str, float] = {}  # clave -> momento (reloj) en que empezó su última operación
        self._en_curso = 0

    @asynccontextmanager
    async def turno(self, clave: str) -> AsyncIterator[None]:
        """Reserva el turno o falla con ``Limitado`` SIN haber empezado nada. Todo es síncrono hasta el ``yield``, así
        que dos peticiones del mismo bucle de eventos no pueden reservar a la vez."""
        ahora = self._reloj()
        ultimo = self._ultimo.get(clave)
        if ultimo is not None and ahora - ultimo < self._intervalo:
            raise Limitado(max(1, math.ceil(self._intervalo - (ahora - ultimo))), "por_usuario")
        if self._en_curso >= self._simultaneas:
            raise Limitado(5, "simultaneas")
        self._recordar(clave, ahora)
        self._en_curso += 1
        try:
            yield
        finally:
            self._en_curso -= 1

    def _recordar(self, clave: str, ahora: float) -> None:
        if clave not in self._ultimo and len(self._ultimo) >= self._max_claves:
            self._ultimo = {c: t for c, t in self._ultimo.items() if ahora - t < self._intervalo}
            while len(self._ultimo) >= self._max_claves:
                del self._ultimo[next(iter(self._ultimo))]  # la más antigua (los diccionarios conservan el orden)
        self._ultimo.pop(clave, None)
        self._ultimo[clave] = ahora


class RegistroDeLimitadores:
    """Los limitadores de UNA aplicación, por nombre (``main.crear_app`` lo guarda en ``app.state.limitadores``).

    Cada aplicación tiene el suyo: dos aplicaciones (p. ej. dos pruebas) no comparten contadores.
    """

    def __init__(self) -> None:
        self._por_nombre: dict[str, LimitadorFrecuencia] = {}

    def obtener(self, nombre: str, intervalo_s: float, simultaneas: int) -> LimitadorFrecuencia:
        limitador = self._por_nombre.get(nombre)
        if limitador is None:
            limitador = LimitadorFrecuencia(intervalo_s, simultaneas)
            self._por_nombre[nombre] = limitador
        return limitador
