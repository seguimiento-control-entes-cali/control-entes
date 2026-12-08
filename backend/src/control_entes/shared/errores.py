"""Errores de negocio comunes a todos los módulos (B-30; sin web ni base).

Los lanzan el dominio, los casos de uso o la infraestructura de un módulo; ``core/errores.py`` los traduce a un problema
RFC 9457 (``registrar_manejadores``). El mensaje va en español y es para el usuario: se responde tal cual y NUNCA se
escribe en el registro técnico (puede repetir lo que el usuario escribió).

* ``NoEncontrado``     → 404 ``no_encontrado`` (p. ej. actualizar un ente que no existe);
* ``Conflicto``        → 409 ``conflicto`` (un nombre único repetido: DISENO_BACKEND §8, «Idempotencia»);
* ``DatosRechazados``  → 422 ``datos_invalidos`` (la base rechazó los datos: validación de un disparador o una
  restricción ``check``; los mensajes de la base en español se pasan tal cual, DISENO_BACKEND §9);
* ``SinPermiso``       → 403 ``sin_permiso`` (B-35: la política de la base rechazó la fila, con el texto de la 3.0
  «Tu rol no tiene permiso para esta operación», ``frontend/src/datos/supabase/index.ts:102-103``).
"""

from __future__ import annotations


class ErrorDeNegocio(Exception):
    """Base de los errores de negocio. ``str(exc)`` es el mensaje para el usuario."""


class NoEncontrado(ErrorDeNegocio):
    """El registro pedido no existe (o la base no lo deja ver)."""


class Conflicto(ErrorDeNegocio):
    """Ya existe un registro con esos datos (restricción única)."""


class DatosRechazados(ErrorDeNegocio):
    """La base rechazó los datos (validación de un disparador o restricción)."""


class SinPermiso(ErrorDeNegocio):
    """La base no deja hacer la operación a este usuario (p. ej. una política RLS rechazó la fila)."""
