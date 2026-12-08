"""Medición de la prueba de carga (B-44): tiempos, percentiles, errores, peticiones por segundo y conexiones.

Percentil por «rango más cercano» (nearest-rank): el valor de la posición ``ceil(p/100 × n)`` de la lista ordenada; con
pocos datos no inventa valores intermedios. Todo tiempo es de reloj de pared medido en el cliente de carga (incluye la
red del runner hasta el backend, que es local, y del backend hasta la base).
"""

from __future__ import annotations

import asyncio
import contextlib
import math
import time
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any, Final

import asyncpg

PERCENTILES: Final = (50, 95, 99)
UMBRAL_P95_S: Final = 2.0  # B-00b: respuesta < 2 s
_SQL_CONEXIONES: Final = """
select count(*) as total,
       count(*) filter (where usename = $1) as del_backend,
       count(*) filter (where usename = $1 and state = 'active') as del_backend_activas,
       count(*) filter (where wait_event_type = 'Lock') as esperando_candado,
       count(*) filter (where wait_event_type = 'Lock' and wait_event = 'advisory') as esperando_candado_auditoria
from pg_stat_activity
"""


def percentil(valores: list[float], p: float) -> float | None:
    if not valores:
        return None
    ordenados = sorted(valores)
    posicion = max(1, math.ceil(p / 100 * len(ordenados)))
    return ordenados[posicion - 1]


@dataclass(frozen=True, slots=True)
class Muestra:
    grupo: str  # pantalla o petición
    estado: int  # código HTTP; 0 = sin respuesta (error de red o tiempo agotado)
    segundos: float
    inicio: float  # segundos desde el comienzo de la corrida


def resumir(muestras: Iterable[Muestra], duracion_s: float) -> dict[str, dict[str, Any]]:
    por_grupo: dict[str, list[Muestra]] = defaultdict(list)
    for m in muestras:
        por_grupo[m.grupo].append(m)
    resumen: dict[str, dict[str, Any]] = {}
    for grupo, lista in sorted(por_grupo.items()):
        tiempos = [m.segundos for m in lista]
        n = len(lista)
        e5xx = sum(1 for m in lista if m.estado >= 500 or m.estado == 0)
        e4xx = sum(1 for m in lista if 400 <= m.estado < 500)
        fila: dict[str, Any] = {"n": n}
        for p in PERCENTILES:
            valor = percentil(tiempos, p)
            fila[f"p{p}_s"] = None if valor is None else round(valor, 3)
        fila["max_s"] = round(max(tiempos), 3) if tiempos else None
        fila["errores_5xx_o_red"] = e5xx
        fila["errores_4xx"] = e4xx
        fila["tasa_5xx_pct"] = round(100 * e5xx / n, 3) if n else None
        fila["por_segundo"] = round(n / duracion_s, 2) if duracion_s > 0 else None
        fila["estados"] = dict(sorted(_contar(m.estado for m in lista).items()))
        resumen[grupo] = fila
    return resumen


def _contar(valores: Iterable[int]) -> dict[int, int]:
    cuenta: dict[int, int] = defaultdict(int)
    for v in valores:
        cuenta[v] += 1
    return dict(cuenta)


def cumple(resumen_pantallas: dict[str, dict[str, Any]]) -> tuple[bool, list[str]]:
    """Criterio de éxito (§6): cada pantalla con p95 < 2 s y 0 respuestas 5xx o sin respuesta."""
    motivos: list[str] = []
    for nombre, fila in resumen_pantallas.items():
        if fila["p95_s"] is not None and fila["p95_s"] >= UMBRAL_P95_S:
            motivos.append(f"{nombre}: p95 {fila['p95_s']} s ≥ {UMBRAL_P95_S} s")
        if fila["errores_5xx_o_red"]:
            motivos.append(f"{nombre}: {fila['errores_5xx_o_red']} respuestas 5xx o sin respuesta")
    return (not motivos, motivos)


@dataclass(slots=True)
class MuestreadorConexiones:
    """Cada ``intervalo_s`` cuenta en ``pg_stat_activity`` las sesiones (todas, las del rol del backend y las que
    esperan un candado; ``advisory`` = el candado 727001 de la auditoría, ``01_schema.sql:188``). Solo lectura. Si la
    consulta no se puede hacer (permisos del pooler), lo anota y sigue: la prueba no depende de esto."""

    url: str = field(repr=False)
    rol_backend: str = "ce_app"
    intervalo_s: float = 2.0
    muestras: list[dict[str, Any]] = field(default_factory=list)
    error: str | None = None

    async def correr(self, parar: asyncio.Event) -> None:
        try:
            con = await asyncpg.connect(self.url, statement_cache_size=0, timeout=30)
        except (OSError, asyncpg.PostgresError) as exc:
            self.error = f"sin conexión para medir ({type(exc).__name__})"
            return
        inicio = time.perf_counter()
        try:
            while not parar.is_set():
                try:
                    fila = await con.fetchrow(_SQL_CONEXIONES, self.rol_backend)
                except asyncpg.PostgresError as exc:
                    self.error = f"no se pudo leer pg_stat_activity ({type(exc).__name__})"
                    return
                if fila is not None:
                    self.muestras.append({"t": round(time.perf_counter() - inicio, 1), **dict(fila)})
                with contextlib.suppress(TimeoutError):
                    await asyncio.wait_for(parar.wait(), timeout=self.intervalo_s)
        finally:
            await con.close()

    def resumen(self) -> dict[str, Any]:
        if not self.muestras:
            return {"muestras": 0, "error": self.error}
        claves = ("total", "del_backend", "del_backend_activas", "esperando_candado", "esperando_candado_auditoria")
        return {
            "muestras": len(self.muestras),
            "error": self.error,
            **{f"max_{c}": max(int(m[c]) for m in self.muestras) for c in claves},
            "promedio_del_backend_activas": round(
                sum(int(m["del_backend_activas"]) for m in self.muestras) / len(self.muestras), 2
            ),
        }
