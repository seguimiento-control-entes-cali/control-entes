"""Repositorio de ``auditoria`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/transacciones.py``).

* eventos: las mismas columnas que pide la 3.0 (``frontend/src/datos/supabase/index.ts:503``), ``order by id desc`` y
  límite por parámetro. ``payload`` y ``cambios`` son ``jsonb``: se piden como texto y se convierten aquí (asyncpg no
  tiene conversor de JSON configurado). ``created_at`` sale en ISO 8601 con zona (``datetime.isoformat``); la Data API
  de Supabase lo escribe con el formato JSON de PostgreSQL, que puede omitir ceros finales de los microsegundos: el
  mismo instante, texto quizá distinto (la 3.0 solo lo convierte a fecha para mostrarlo, ``auditoria.ts:53``).
* verificación: ``public.verificar_cadena_auditoria()`` (``supabase/01_schema.sql:248-268``), en solo lectura.
"""

from __future__ import annotations

import json
from datetime import datetime
from typing import Final

from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.auditoria.dominio.modelos import EventoAuditoria, ResultadoVerificacion

_SQL_EVENTOS: Final = (
    "select a.id, a.tabla, a.accion, a.registro_id, a.usuario, a.payload::text as payload,"
    " a.cambios::text as cambios, a.prev_hash, a.hash, a.created_at"
    " from public.audit_log a order by a.id desc limit $1"
)
_SQL_VERIFICAR: Final = "select v.ok, v.total, v.primer_id_roto from public.verificar_cadena_auditoria() v"


def _fecha(valor: object) -> str:
    return valor.isoformat() if isinstance(valor, datetime) else str(valor)


class RepositorioAuditoriaBd:
    """Una transacción corta y de solo lectura por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def eventos_recientes(self, limite: int) -> list[EventoAuditoria]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_EVENTOS, limite)
        return [
            EventoAuditoria(
                id=int(f["id"]),
                tabla=str(f["tabla"]),
                accion=str(f["accion"]),
                registro_id=str(f["registro_id"]),
                usuario=str(f["usuario"]),
                payload=json.loads(f["payload"]),
                cambios=json.loads(f["cambios"]),
                prev_hash=str(f["prev_hash"]),
                hash=str(f["hash"]),
                created_at=_fecha(f["created_at"]),
            )
            for f in filas
        ]

    async def verificar_cadena(self) -> ResultadoVerificacion | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_VERIFICAR)
        if fila is None:
            return None
        roto = fila["primer_id_roto"]
        return ResultadoVerificacion(
            ok=bool(fila["ok"]), total=int(fila["total"]), primer_id_roto=int(roto) if roto is not None else None
        )
