"""Tipos y reglas del módulo ``auditoria`` (sin web ni base)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Final, Protocol

# «Los 300 eventos más recientes, del más nuevo al más antiguo» (frontend/src/datos/contratos/index.ts:184;
# la 3.0 pide .order('id', { ascending: false }).limit(300), frontend/src/datos/supabase/index.ts:504-505).
MAXIMO_EVENTOS: Final = 300

# Mismo texto que la 3.0 cuando la función no devuelve fila (frontend/src/datos/supabase/index.ts:513).
MENSAJE_SIN_RESULTADO: Final = "La verificación no devolvió resultado."


@dataclass(frozen=True, slots=True)
class EventoAuditoria:
    """Una fila de ``public.audit_log`` (``supabase/01_schema.sql:153-164``) con los campos de ``EventoAuditoria`` de
    la 3.0 (``frontend/src/dominio/auditoria.ts:6-17``). ``created_at`` va en texto ISO 8601."""

    id: int
    tabla: str
    accion: str
    registro_id: str
    usuario: str
    payload: Any
    cambios: Any
    prev_hash: str
    hash: str
    created_at: str


@dataclass(frozen=True, slots=True)
class ResultadoVerificacion:
    """Resultado de ``public.verificar_cadena_auditoria()`` (``supabase/01_schema.sql:248-268``)."""

    ok: bool
    total: int
    primer_id_roto: int | None


class SinResultado(Exception):
    """La verificación no devolvió ninguna fila (no debería pasar: la función siempre devuelve una)."""


class RepositorioAuditoria(Protocol):
    """Lo que el caso de uso necesita de la base; la implementación actúa SIEMPRE como el usuario de la sesión."""

    async def eventos_recientes(self, limite: int) -> list[EventoAuditoria]: ...

    async def verificar_cadena(self) -> ResultadoVerificacion | None: ...
