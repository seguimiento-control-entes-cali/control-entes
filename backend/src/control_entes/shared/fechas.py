"""Un solo formato de fecha y hora en toda la API, igual al de PostgREST (AD-33; DISENO_BACKEND §27)."""

from __future__ import annotations

from datetime import datetime


def marca_como_postgresql(valor: datetime) -> str:
    """``timestamptz`` en el texto que PostgreSQL pone en JSON (y PostgREST entrega a la 3.0): ISO 8601 con zona y los
    microsegundos SIN ceros a la derecha (``…55.16004+00:00``, no ``…55.160040+00:00``; sin fracción si son 0).
    ``datetime.isoformat`` siempre escribe 6 cifras: la prueba de integración lo detectó comparando con ``to_jsonb``."""
    texto = valor.isoformat()
    if not valor.microsecond:
        return texto
    fecha_hora, punto, resto = texto.partition(".")
    fraccion, zona = resto[:6], resto[6:]
    return fecha_hora + punto + fraccion.rstrip("0") + zona


def marca_de_fila(valor: object) -> str:
    """Una columna ``timestamptz`` de una fila de la base, como la entrega PostgREST."""
    return marca_como_postgresql(valor) if isinstance(valor, datetime) else str(valor)
