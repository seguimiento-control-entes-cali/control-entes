"""Días hábiles de Colombia: copia en Python de ``frontend/src/dominio/dias-habiles.ts`` y ``fechas.ts`` (3.0), que a su
vez son el porte de ``src/js/02-utilidades.js`` (2.x).

Festivos según la Ley 51 de 1983 («Ley Emiliani») y la Ley 2578 de 2026 (``dias-habiles.ts:1-3``): fijos; trasladables
al lunes siguiente; y los que dependen de la Pascua (Jueves y Viernes Santo, Ascensión, Corpus Christi y Sagrado
Corazón). Las fechas viajan como TEXTO ``AAAA-MM-DD`` igual que en la 3.0 (así ``habiles_entre`` se comporta igual
incluso con una fecha vacía). La paridad con el TypeScript la comprueba ``tests/unit/test_historico.py`` contra
``tests/unit/paridad_historico.json`` (generado por ``generar_paridad_historico.mjs`` con el código de la 3.0).
"""

from __future__ import annotations

import re
from datetime import date, timedelta
from functools import lru_cache
from typing import Final

_FIJOS: Final = ((1, 1), (5, 1), (7, 20), (8, 7), (12, 8), (12, 25))  # dias-habiles.ts:31-38
_TRASLADABLES: Final = ((1, 6), (3, 19), (6, 29), (8, 15), (10, 12), (11, 1), (11, 11))  # :39-47
_DESDE_PASCUA_AL_LUNES: Final = (39, 60, 68)  # Ascensión, Corpus Christi, Sagrado Corazón (:63)


def _fecha(texto: str) -> date:
    """``partes`` de ``fechas.ts:11-15``: toma los 10 primeros caracteres (acepta un timestamp) o falla."""
    return date.fromisoformat(str(texto)[:10])


def sumar_dias(fecha: str, n: int) -> str:
    """``sumarDias`` (``fechas.ts:24-26``)."""
    return (_fecha(fecha) + timedelta(days=n)).isoformat()


def _dia_semana(d: date) -> int:
    """0 domingo … 6 sábado, como ``getUTCDay`` (``fechas.ts:34-36``)."""
    return (d.weekday() + 1) % 7


def pascua(anio: int) -> date:
    """Domingo de Pascua (algoritmo de Meeus/Jones/Butcher, ``dias-habiles.ts:7-23``)."""
    a = anio % 19
    b = anio // 100
    c = anio % 100
    d = b // 4
    e = b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i = c // 4
    k = c % 4
    lq = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * lq) // 451
    mes = (h + lq - 7 * m + 114) // 31
    dia = ((h + lq - 7 * m + 114) % 31) + 1
    return date(anio, mes, dia)


def _al_lunes(d: date) -> date:
    """Si no es lunes, el lunes siguiente (``dias-habiles.ts:26-29``)."""
    w = _dia_semana(d)
    return d if w == 1 else d + timedelta(days=(8 - w) % 7)


@lru_cache(maxsize=64)
def festivos_colombia(anio: int) -> frozenset[str]:
    """Festivos de un año como ``AAAA-MM-DD`` (``festivosColombia``, ``dias-habiles.ts:52-66``)."""
    dias: set[date] = {date(anio, m, d) for m, d in _FIJOS}
    dias |= {_al_lunes(date(anio, m, d)) for m, d in _TRASLADABLES}
    if anio >= 2026:  # Ley 2578 de 2026: Nuestra Señora del Rosario de Chiquinquirá (9 de julio), trasladable
        dias.add(_al_lunes(date(anio, 7, 9)))
    p = pascua(anio)
    dias.add(p - timedelta(days=3))  # Jueves Santo
    dias.add(p - timedelta(days=2))  # Viernes Santo
    dias |= {_al_lunes(p + timedelta(days=n)) for n in _DESDE_PASCUA_AL_LUNES}
    return frozenset(x.isoformat() for x in dias)


def es_habil(fecha: str) -> bool:
    """De lunes a viernes y no festivo (``esHabil``, ``dias-habiles.ts:69-72``)."""
    d = _fecha(fecha)
    return _dia_semana(d) not in (0, 6) and d.isoformat() not in festivos_colombia(d.year)


def habiles_entre(desde: str, hasta: str) -> int:
    """Días hábiles entre dos fechas, sin contar la inicial (``habilesEntre``, ``historico.ts:117-124``). Compara TEXTO,
    como la 3.0: si ``hasta`` es anterior, igual o vacía, da 0."""
    rapido = contar_habiles(desde, hasta)
    if rapido is not None:
        return rapido
    return habiles_dia_por_dia(desde, hasta)


def habiles_dia_por_dia(desde: str, hasta: str) -> int:
    """Conteo día por día (``habilesDiaPorDia``, ``historico.ts``): respaldo y referencia de las pruebas."""
    d = str(desde)[:10]
    f = str(hasta)[:10]
    n = 0
    while d < f:
        d = sumar_dias(d, 1)
        if es_habil(d):
            n += 1
    return n


_RE_DIA: Final = re.compile(r"\d{4}-\d{2}-\d{2}")


def contar_habiles(desde: str, hasta: str) -> int | None:
    """Días hábiles en (desde, hasta] sin recorrer cada día (``contarHabiles``, ``dias-habiles.ts``): lunes a viernes
    por semanas completas menos los festivos que caen entre semana. 0 si ``hasta`` ≤ ``desde`` como texto; ``None`` si
    alguna fecha no es un día real AAAA-MM-DD (entonces se cuenta día por día, como antes)."""
    a = str(desde)[:10]
    b = str(hasta)[:10]
    if not a < b:
        return 0
    if not _RE_DIA.fullmatch(a) or not _RE_DIA.fullmatch(b):
        return None
    try:
        da, db = date.fromisoformat(a), date.fromisoformat(b)
    except ValueError:
        return None
    n = (db - da).days
    habiles = (n // 7) * 5
    w = _dia_semana(da)
    for _ in range(n % 7):
        w = (w + 1) % 7
        if w not in (0, 6):
            habiles += 1
    for anio in range(da.year, db.year + 1):
        for f in festivos_colombia(anio):
            if a < f <= b and _dia_semana(date.fromisoformat(f)) not in (0, 6):
                habiles -= 1
    return habiles
