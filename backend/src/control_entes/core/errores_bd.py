"""Traducción de los rechazos de la base en una ESCRITURA a errores de negocio (B-30; DISENO_BACKEND §8 y §9).

Uso, en la infraestructura de un módulo (por FUERA de la transacción, para que esta se deshaga antes)::

    with errores_de_escritura({"entes_nombre_key": "Ya existe un ente de control con ese nombre."}):
        async with transacciones.abrir() as bd:
            await bd.execute(...)

* restricción única (23505) → ``Conflicto`` con el mensaje de esa restricción, o el genérico de la 3.0
  («Ya existe un registro con esos datos», ``frontend/src/datos/supabase/index.ts:104``);
* ``raise exception`` de PL/pgSQL (P0001) → ``DatosRechazados`` con el TEXTO DE LA BASE tal cual: son las validaciones
  de los scripts del repositorio, escritas en español para el usuario (p. ej. ``07_correo_institucional.sql:26-41``),
  y la 3.0 ya las muestra (``index.ts:1146-1150``);
* ``check``, ``not null`` y texto demasiado largo → ``DatosRechazados`` con un texto propio (el de PostgreSQL va en
  inglés y nombra columnas internas).

Lo demás (permiso negado, base caída...) sigue su camino: lo traducen ``core/bd.py`` (403 y 503) o el 500 genérico.
Nada de esto se escribe en el registro técnico: el mensaje puede repetir lo que escribió el usuario.
"""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from typing import Final

import asyncpg

from control_entes.shared.errores import Conflicto, DatosRechazados

MENSAJE_DUPLICADO: Final = "Ya existe un registro con esos datos."
MENSAJE_RESTRICCION: Final = "Los datos no cumplen las reglas de la base de datos."


@contextmanager
def errores_de_escritura(mensajes_por_restriccion: Mapping[str, str] | None = None) -> Iterator[None]:
    """Convierte los rechazos de datos de la base en ``Conflicto`` o ``DatosRechazados`` (ver el módulo)."""
    mensajes = mensajes_por_restriccion or {}
    try:
        yield
    except asyncpg.UniqueViolationError as exc:
        raise Conflicto(mensajes.get(exc.constraint_name or "", MENSAJE_DUPLICADO)) from exc
    except asyncpg.RaiseError as exc:
        raise DatosRechazados(exc.message or MENSAJE_RESTRICCION) from exc
    except (
        asyncpg.CheckViolationError,
        asyncpg.NotNullViolationError,
        asyncpg.StringDataRightTruncationError,
    ) as exc:
        raise DatosRechazados(mensajes.get(getattr(exc, "constraint_name", None) or "", MENSAJE_RESTRICCION)) from exc
