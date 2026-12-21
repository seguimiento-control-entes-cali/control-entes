"""PARTE 4 de ``planes`` (B-36) sobre PostgreSQL, SIEMPRE como el usuario (``core/transacciones.py``: ``set local role
authenticated`` con sus claims). La base decide (ver ``dominio/parte4.py``); el backend NUNCA escribe en ``audit_log``
(lo hacen los disparadores ``trg_audit_*``; las funciones del módulo activan ``pm.interno`` ellas mismas).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros; texto LITERAL, como exige
``tests/unit/test_candados_sql.py``):

* prórroga e informe: ``insert ... returning id`` y ``update`` con ``case when '<columna>' = any($1::text[])`` (igual
  que la parte 2, ``escrituras_bd.py``: solo cambian las columnas recibidas; las demás se asignan a sí mismas y la
  guarda del 44, que compara ``to_jsonb(new)`` con ``to_jsonb(old)`` (44:171-174), no ve cambio en ellas). 0 filas →
  en la misma transacción, ¿el usuario la ve? (403 o 404);
* funciones: ``select public.pm_*(…)`` con los mismos argumentos que la RPC de la 3.0 (``frontend/src/datos/supabase/
  index.ts:692-720``, :774-786 y :853-874). ``pm_papelera`` y ``pm_buscar_informe`` se leen en una transacción de solo
  lectura (son ``stable``), con sus columnas SIN alias (la lista blanca no admite calificar columnas calculadas).

Errores (por FUERA de la transacción, que ya se deshizo): ``errores_de_planes`` de la parte 2 (RLS → 403, ``raise
exception`` → 422 con el texto de la base, llave foránea → 422) con los textos de ``MENSAJES_DE_RESTRICCION_P4``.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from typing import Final
from uuid import UUID

from control_entes.core.contexto_bd import ConexionUsuario
from control_entes.core.errores_bd import errores_de_escritura
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.planes.dominio.escrituras import Resultado
from control_entes.modules.planes.dominio.modelos import Fila, fila_json
from control_entes.modules.planes.dominio.parte4 import (
    COLUMNAS_AL_ACTUALIZAR_P4,
    COLUMNAS_AL_CREAR_P4,
    COLUMNAS_BUSCAR_INFORME,
    COLUMNAS_PAPELERA,
    MENSAJES_DE_RESTRICCION_P4,
    CambioP4,
    TipoParte4,
)
from control_entes.modules.planes.infraestructura.escrituras_bd import errores_de_planes

_SQL_CREAR_PRORROGA: Final = (
    "insert into public.pm_prorrogas (plan_id, accion_id, tipo, corte, fecha_solicitud, radicado_solicitud, "
    "fecha_vencimiento_anterior, fecha_nueva, estado, observaciones) values ($1::uuid, $2::uuid, $3::text, $4::date, "
    "$5::date, $6::text, $7::date, $8::date, $9::text, $10::text) returning id"
)
_SQL_ACTUALIZAR_PRORROGA: Final = (
    "update public.pm_prorrogas r set plan_id = case when 'plan_id' = any($1::text[]) then $2::uuid else r.plan_id "
    "end, accion_id = case when 'accion_id' = any($1::text[]) then $3::uuid else r.accion_id end, tipo = case when "
    "'tipo' = any($1::text[]) then $4::text else r.tipo end, corte = case when 'corte' = any($1::text[]) then "
    "$5::date else r.corte end, fecha_solicitud = case when 'fecha_solicitud' = any($1::text[]) then $6::date else "
    "r.fecha_solicitud end, radicado_solicitud = case when 'radicado_solicitud' = any($1::text[]) then $7::text "
    "else r.radicado_solicitud end, fecha_vencimiento_anterior = case when 'fecha_vencimiento_anterior' = "
    "any($1::text[]) then $8::date else r.fecha_vencimiento_anterior end, fecha_nueva = case when 'fecha_nueva' = "
    "any($1::text[]) then $9::date else r.fecha_nueva end, estado = case when 'estado' = any($1::text[]) then "
    "$10::text else r.estado end, observaciones = case when 'observaciones' = any($1::text[]) then $11::text else "
    "r.observaciones end where r.id = $12 returning r.id"
)
_SQL_VISIBLE_PRORROGA: Final = "select exists (select 1 from public.pm_prorrogas r where r.id = $1) as visible"
_SQL_CREAR_INFORME: Final = (
    "insert into public.pm_informes_avance (plan_id, corte, fecha_envio, radicado_orfeo, documento_id, "
    "observaciones) values ($1::uuid, $2::date, $3::date, $4::text, $5::uuid, $6::text) returning id"
)
_SQL_ACTUALIZAR_INFORME: Final = (
    "update public.pm_informes_avance i set plan_id = case when 'plan_id' = any($1::text[]) then $2::uuid else "
    "i.plan_id end, corte = case when 'corte' = any($1::text[]) then $3::date else i.corte end, fecha_envio = case "
    "when 'fecha_envio' = any($1::text[]) then $4::date else i.fecha_envio end, radicado_orfeo = case when "
    "'radicado_orfeo' = any($1::text[]) then $5::text else i.radicado_orfeo end, documento_id = case when "
    "'documento_id' = any($1::text[]) then $6::uuid else i.documento_id end, observaciones = case when "
    "'observaciones' = any($1::text[]) then $7::text else i.observaciones end where i.id = $8 returning i.id"
)
_SQL_VISIBLE_INFORME: Final = "select exists (select 1 from public.pm_informes_avance i where i.id = $1) as visible"
_SQL_IMPORTAR: Final = "select public.pm_importar($1::jsonb)"
_SQL_PAPELERA: Final = (
    "select audit_id, tabla, registro_id, plan_id, descripcion, eliminado_por, eliminado_at, dependientes, motivo, "
    "motivo_por from public.pm_papelera_con_motivo()"
)
_SQL_RESTAURAR: Final = "select public.pm_restaurar($1::bigint)"
_SQL_RESOLVER_PRORROGA: Final = "select public.pm_resolver_prorroga($1::uuid, $2::text, $3::text, $4::date)"
_SQL_ENVIAR_FORMULACION: Final = "select public.pm_enviar_formulacion($1::uuid)"
_SQL_REVISAR_FORMULACION: Final = "select public.pm_revisar_formulacion($1::uuid, $2::text, $3::text)"
_SQL_MARCAR_SIA: Final = "select public.pm_marcar_sia($1::uuid, $2::date)"
_SQL_BUSCAR_INFORME: Final = (
    "select plan_id, ejercicio, creado_por, fecha_suscripcion from public.pm_buscar_informe($1::text, $2::text)"
)


@contextmanager
def errores_de_planes_p4() -> Iterator[None]:
    """``errores_de_planes`` (parte 2) con los textos de las restricciones de prórrogas e informes."""
    with errores_de_planes(), errores_de_escritura(MENSAJES_DE_RESTRICCION_P4):
        yield


async def _insertar(bd: ConexionUsuario, tipo: TipoParte4, parametros: list[object]) -> object:
    if tipo == "pror":
        return await bd.fetchval(_SQL_CREAR_PRORROGA, *parametros)
    return await bd.fetchval(_SQL_CREAR_INFORME, *parametros)


async def _actualizar(bd: ConexionUsuario, tipo: TipoParte4, parametros: list[object]) -> object:
    if tipo == "pror":
        return await bd.fetchval(_SQL_ACTUALIZAR_PRORROGA, *parametros)
    return await bd.fetchval(_SQL_ACTUALIZAR_INFORME, *parametros)


async def _visible(bd: ConexionUsuario, tipo: TipoParte4, registro: UUID) -> bool:
    if tipo == "pror":
        return bool(await bd.fetchval(_SQL_VISIBLE_PRORROGA, registro))
    return bool(await bd.fetchval(_SQL_VISIBLE_INFORME, registro))


class RepositorioParte4Bd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def crear(self, cambio: CambioP4) -> str:
        parametros: list[object] = [cambio.valores[c] for c in COLUMNAS_AL_CREAR_P4[cambio.tipo]]
        with errores_de_planes_p4():
            async with self._transacciones.abrir() as bd:
                nuevo = await _insertar(bd, cambio.tipo, parametros)
        return str(nuevo)

    async def actualizar(self, cambio: CambioP4, registro_id: str) -> Resultado:
        columnas = COLUMNAS_AL_ACTUALIZAR_P4[cambio.tipo]
        recibidas = [c for c in columnas if c in cambio.valores]
        registro = UUID(registro_id)
        parametros: list[object] = [recibidas, *(cambio.valores.get(c) for c in columnas), registro]
        with errores_de_planes_p4():
            async with self._transacciones.abrir() as bd:
                hecho = await _actualizar(bd, cambio.tipo, parametros)
                if hecho is None:
                    return "sin_permiso" if await _visible(bd, cambio.tipo, registro) else "no_visible"
        return "hecho"

    async def importar(self, carga_json: str) -> str:
        with errores_de_planes_p4():
            async with self._transacciones.abrir() as bd:
                plan = await bd.fetchval(_SQL_IMPORTAR, carga_json)
        return str(plan)

    async def papelera(self) -> list[Fila]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_PAPELERA)
        return [fila_json(COLUMNAS_PAPELERA, f) for f in filas]

    async def restaurar(self, audit_id: int) -> str:
        with errores_de_planes_p4():
            async with self._transacciones.abrir() as bd:
                resumen = await bd.fetchval(_SQL_RESTAURAR, audit_id)
        return str(resumen)

    async def resolver_prorroga(self, prorroga_id: str, estado: str, radicado: str, fecha: date) -> None:
        with errores_de_planes_p4():
            async with self._transacciones.abrir() as bd:
                await bd.execute(_SQL_RESOLVER_PRORROGA, UUID(prorroga_id), estado, radicado, fecha)

    async def enviar_formulacion(self, hallazgo_id: str) -> None:
        with errores_de_planes_p4():
            async with self._transacciones.abrir() as bd:
                await bd.execute(_SQL_ENVIAR_FORMULACION, UUID(hallazgo_id))

    async def revisar_formulacion(self, hallazgo_id: str, estado: str, observacion: str) -> None:
        with errores_de_planes_p4():
            async with self._transacciones.abrir() as bd:
                await bd.execute(_SQL_REVISAR_FORMULACION, UUID(hallazgo_id), estado, observacion)

    async def marcar_sia(self, plan_id: str, fecha: date) -> int:
        with errores_de_planes_p4():
            async with self._transacciones.abrir() as bd:
                n = await bd.fetchval(_SQL_MARCAR_SIA, UUID(plan_id), fecha)
        return int(n)

    async def buscar_informe(self, contraloria: str, numero: str) -> list[Fila]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_BUSCAR_INFORME, contraloria, numero)
        return [fila_json(COLUMNAS_BUSCAR_INFORME, f) for f in filas]
