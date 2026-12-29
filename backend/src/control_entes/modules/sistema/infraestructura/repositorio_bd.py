"""Repositorio de ``sistema`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/transacciones.py``).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros):

* configuración: ``select c.*`` de ``public.config`` (``config_read``, ``01_schema.sql:338``), como el
  ``select('*')`` de la 3.0 (``frontend/src/datos/supabase/index.ts:880-890``): así una columna de un script que no
  está instalado simplemente no llega. Se devuelven solo las columnas que la 3.0 conoce (``CAMPOS_CONFIGURACION``);
* guardar: una sentencia FIJA por tarjeta de la pantalla (parámetros, resumen, avisos, avisos de requerimientos
  del 66 y firmante; ``coalesce``
  deja igual lo que no vino), todas en una transacción: la regla 5 de la lista blanca no deja armar el SQL con texto.
  Así queda UNA fila de auditoría por tarjeta guardada, como con la 3.0 (B-51), y las columnas de un script que
  no está instalado solo se nombran si se piden. ``config_write``
  (``01:339``) decide; si no actualiza nada, 403. Una columna que no existe (script sin instalar) → 422;
* errores del navegador: ``public.registrar_error_app($1, $2::jsonb)`` (``17:50-63``; la 3.0, ``index.ts:877-879``);
* salud del sistema: ``eventos_sistema`` de nivel error o aviso sin revisar, los 20 más recientes (``index.ts:930-939``;
  ``eventos_leer``, ``17:40-41``); marcar revisado: ``update … set revisado = true`` (``index.ts:940-943``;
  ``eventos_revisar``, ``17:43-44``, y el permiso de columna ``update (revisado)``, ``17:46``);
* últimas cargas: las 5 más recientes de ``historico_cargas`` (``index.ts:944-950``; ``hcargas_read``, ``16:26-27``).
  Si la tabla no existe (script 16 sin instalar), ``None``, como la 3.0.

``detalle`` (jsonb) se pide como texto y se convierte aquí (asyncpg no trae conversor de jsonb; igual que
``modules/auditoria``).
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, datetime
from typing import Any, Final

import asyncpg

from control_entes.core.errores_bd import errores_de_escritura
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.sistema.dominio.modelos import (
    CAMPOS_CONFIGURACION,
    CONFIGURACION_POR_DEFECTO,
    LIMITE_CARGAS,
    LIMITE_EVENTOS,
    MENSAJE_DIAS,
    MENSAJE_EVENTO_NO_EXISTE,
    MENSAJE_FALTA_SCRIPT,
    MENSAJE_SIN_PERMISO_CONFIG,
    CambiosConfiguracion,
    CargaExcel,
    EventoSistema,
)
from control_entes.shared.errores import DatosRechazados, NoEncontrado, SinPermiso
from control_entes.shared.fechas import marca_como_postgresql

_SQL_CONFIGURACION: Final = "select c.* from public.config c where c.id = 1"
_SQL_PARAMETROS: Final = (
    "update public.config set dias_rojo = coalesce($1, dias_rojo),"
    " correo_disciplinario = coalesce($2, correo_disciplinario) where id = 1 returning id"
)
_SQL_RESUMEN_ACTIVO: Final = "update public.config set resumen_activo = $1 where id = 1 returning id"
_SQL_AVISOS: Final = (
    "update public.config set avisos_activo = coalesce($1, avisos_activo),"
    " avisos_copia_correo = coalesce($2, avisos_copia_correo) where id = 1 returning id"
)
_SQL_AVISOS_REQ: Final = (
    "update public.config set avisos_req_activo = coalesce($1, avisos_req_activo),"
    " avisos_req_copia_ci = coalesce($2, avisos_req_copia_ci) where id = 1 returning id"
)
# Script 68: la misma tarjeta con la casilla «Enviar también a las dependencias». Solo se usa si se pide ese campo (así,
# sin el 68 instalado, la tarjeta sin el campo sigue funcionando); una sola sentencia = una sola fila de auditoría.
_SQL_AVISOS_REQ_68: Final = (
    "update public.config set avisos_req_activo = coalesce($1, avisos_req_activo),"
    " avisos_req_copia_ci = coalesce($2, avisos_req_copia_ci),"
    " avisos_req_a_dependencias = coalesce($3, avisos_req_a_dependencias) where id = 1 returning id"
)
_SQL_FIRMANTE: Final = (
    "update public.config set firmante_planes_nombre = coalesce($1, firmante_planes_nombre),"
    " firmante_planes_cargo = coalesce($2, firmante_planes_cargo) where id = 1 returning id"
)
_SQL_REGISTRAR_ERROR: Final = "select public.registrar_error_app($1, $2::jsonb)"
_SQL_EVENTOS: Final = (
    "select e.id, e.created_at, e.origen, e.nivel, e.mensaje, e.detalle::text as detalle, e.usuario"
    " from public.eventos_sistema e where e.nivel in ('error', 'aviso') and e.revisado = false"
    " order by e.created_at desc, e.id desc limit $1"
)
_SQL_MARCAR_REVISADO: Final = "update public.eventos_sistema set revisado = true where id = $1 returning id"
_SQL_CARGAS: Final = (
    "select h.created_at, h.vigencias, h.registros, h.usuario from public.historico_cargas h"
    " order by h.created_at desc, h.id desc limit $1"
)

# check de config.dias_rojo (01_schema.sql:18, nombre que le da PostgreSQL): el texto de la pantalla.
_MENSAJES_DE_RESTRICCION: Final = {"config_dias_rojo_check": MENSAJE_DIAS}


def _valor(valor: object) -> object:
    """Fechas y marcas de tiempo con el texto que entrega PostgREST; lo demás tal cual."""
    if isinstance(valor, datetime):
        return marca_como_postgresql(valor)
    if isinstance(valor, date):
        return valor.isoformat()
    return valor


@contextmanager
def _errores_de_configuracion() -> Iterator[None]:
    try:
        with errores_de_escritura(_MENSAJES_DE_RESTRICCION):
            yield
    except asyncpg.UndefinedColumnError as exc:
        raise DatosRechazados(MENSAJE_FALTA_SCRIPT) from exc
    except asyncpg.InsufficientPrivilegeError as exc:
        raise SinPermiso(MENSAJE_SIN_PERMISO_CONFIG) from exc


class RepositorioSistemaBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def configuracion(self) -> dict[str, object]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_CONFIGURACION)
        if fila is None:
            return dict(CONFIGURACION_POR_DEFECTO)
        columnas = dict(fila.items())
        return {c: _valor(columnas[c]) for c in CAMPOS_CONFIGURACION if c in columnas}

    async def guardar_configuracion(self, cambios: CambiosConfiguracion) -> None:
        with _errores_de_configuracion():
            async with self._transacciones.abrir() as bd:
                hechos: list[object] = []
                if cambios.dias_rojo is not None or cambios.correo_disciplinario is not None:
                    hechos.append(await bd.fetchval(_SQL_PARAMETROS, cambios.dias_rojo, cambios.correo_disciplinario))
                if cambios.resumen_activo is not None:
                    hechos.append(await bd.fetchval(_SQL_RESUMEN_ACTIVO, cambios.resumen_activo))
                if cambios.avisos_activo is not None or cambios.avisos_copia_correo is not None:
                    hechos.append(await bd.fetchval(_SQL_AVISOS, cambios.avisos_activo, cambios.avisos_copia_correo))
                if cambios.avisos_req_a_dependencias is not None:
                    hechos.append(
                        await bd.fetchval(
                            _SQL_AVISOS_REQ_68,
                            cambios.avisos_req_activo,
                            cambios.avisos_req_copia_ci,
                            cambios.avisos_req_a_dependencias,
                        )
                    )
                elif cambios.avisos_req_activo is not None or cambios.avisos_req_copia_ci is not None:
                    hechos.append(
                        await bd.fetchval(_SQL_AVISOS_REQ, cambios.avisos_req_activo, cambios.avisos_req_copia_ci)
                    )
                if cambios.firmante_planes_nombre is not None or cambios.firmante_planes_cargo is not None:
                    hechos.append(
                        await bd.fetchval(_SQL_FIRMANTE, cambios.firmante_planes_nombre, cambios.firmante_planes_cargo)
                    )
                if any(h is None for h in hechos):
                    # La política no dejó actualizar la fila: se deshace todo lo de esta petición.
                    raise SinPermiso(MENSAJE_SIN_PERMISO_CONFIG)

    async def registrar_error(self, mensaje: str, detalle: dict[str, Any]) -> None:
        async with self._transacciones.abrir() as bd:
            await bd.fetchval(_SQL_REGISTRAR_ERROR, mensaje, json.dumps(detalle, ensure_ascii=False))

    async def eventos(self) -> list[EventoSistema]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_EVENTOS, LIMITE_EVENTOS)
        return [
            EventoSistema(
                id=int(f["id"]),
                created_at=str(_valor(f["created_at"])),
                origen=str(f["origen"]),
                nivel=str(f["nivel"]),
                mensaje=str(f["mensaje"]),
                detalle=json.loads(f["detalle"]) if f["detalle"] is not None else None,
                usuario=None if f["usuario"] is None else str(f["usuario"]),
            )
            for f in filas
        ]

    async def marcar_revisado(self, evento_id: int) -> None:
        async with self._transacciones.abrir() as bd:
            hecho = await bd.fetchval(_SQL_MARCAR_REVISADO, evento_id)
        if hecho is None:
            # eventos_revisar (17:43-44) no deja ver la fila (otro rol) o no existe: para quien pide, no existe.
            raise NoEncontrado(MENSAJE_EVENTO_NO_EXISTE)

    async def ultimas_cargas(self) -> list[CargaExcel] | None:
        try:
            async with self._transacciones.abrir(solo_lectura=True) as bd:
                filas = await bd.fetch(_SQL_CARGAS, LIMITE_CARGAS)
        except asyncpg.UndefinedTableError:
            return None  # script 16 sin instalar (la 3.0 devuelve null si la consulta falla, index.ts:950)
        return [
            CargaExcel(
                created_at=str(_valor(f["created_at"])),
                vigencias=None if f["vigencias"] is None else [int(v) for v in f["vigencias"]],
                registros=int(f["registros"]),
                usuario=str(f["usuario"]),
            )
            for f in filas
        ]
